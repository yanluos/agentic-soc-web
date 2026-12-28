import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  ShieldAlert,
  GitBranch,
  ShieldCheck,
  Inbox,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Stamp,
  RefreshCw,
  ArrowRight,
} from "lucide-react"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { cardHover, rowHover } from "@/lib/styles"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { IconButton } from "@/components/IconButton.jsx"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { buildTablePath } from "@/api.js"
import { normalizeNocoRecords, getRecordFields, getRecordId } from "@/utils.js"
import { hasModule } from "@/platform/permissions.js"
import { subscribeWorkflowEvents } from "@/lib/workflowEvents.js"

function greeting(now = new Date()) {
  const h = now.getHours()
  if (h < 6) return "夜深了"
  if (h < 12) return "早上好"
  if (h < 14) return "中午好"
  if (h < 18) return "下午好"
  return "晚上好"
}

// Timestamps look like "2026-06-15 02:32:11+00:00" (CreatedAt, UTC) or
// "2026-06-15 10:32:11" (事件发生时间, local) — make them Date-parsable.
function parseTs(s) {
  if (!s) return null
  const d = new Date(String(s).replace(" ", "T"))
  return Number.isNaN(d.getTime()) ? null : d
}

// ---------------------------------------------------------------------------
// Operation cycle = Saturday 00:00:00 → the following Friday 23:59:59.
// The current cycle's Saturday is the most recent Saturday on-or-before today
// (i.e. "上周六" for a Mon–Fri workweek), ending on "本周五".
// ---------------------------------------------------------------------------

const CYCLE_COUNT = 12 // how many recent cycles to offer in the picker

function cycleStartForDate(d) {
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const daysSinceSat = (start.getDay() - 6 + 7) % 7 // Sat = 6
  start.setDate(start.getDate() - daysSinceSat)
  return start
}

function buildCycles(now = new Date(), count = CYCLE_COUNT) {
  const base = cycleStartForDate(now)
  const cycles = []
  for (let i = 0; i < count; i++) {
    const start = new Date(base)
    start.setDate(start.getDate() - 7 * i)
    const end = new Date(start)
    end.setDate(end.getDate() + 6)
    end.setHours(23, 59, 59, 999)
    cycles.push({ start, end })
  }
  return cycles
}

const md = (d) => `${d.getMonth() + 1}/${d.getDate()}`
function cycleLabel(c) {
  return `${md(c.start)} – ${md(c.end)}`
}

// Local YYYY-MM-DD for NocoDB exactDate filters.
function fmtDate(d) {
  const p = (n) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

// Server-side date window for a cycle on a given date field. CreatedAt is
// stored UTC while the cycle boundaries are local, so widen its exactDate
// range by a day on each side; 事件发生时间 is stored as local time, so the
// cycle dates match directly. The precise ms-level trim happens client-side
// in `inWindow`.
function whereForCycle(cycle, field = "CreatedAt") {
  const lo = new Date(cycle.start)
  const hi = new Date(cycle.end)
  if (field === "CreatedAt") {
    lo.setDate(lo.getDate() - 1)
    hi.setDate(hi.getDate() + 1)
  }
  return `(${field},ge,exactDate,${fmtDate(lo)})~and(${field},le,exactDate,${fmtDate(hi)})`
}

const VISIBLE_CYCLES = 3 // chips shown at once in the picker

// "3 分钟前" style age for list rows.
function timeAgo(d, now = new Date()) {
  if (!d) return ""
  const s = Math.max(0, Math.floor((now.getTime() - d.getTime()) / 1000))
  if (s < 60) return "刚刚"
  if (s < 3600) return `${Math.floor(s / 60)} 分钟前`
  if (s < 86400) return `${Math.floor(s / 3600)} 小时前`
  return `${Math.floor(s / 86400)} 天前`
}

function riskVariant(risk) {
  const s = String(risk || "")
  if (s.includes("高")) return "destructive"
  if (s.includes("中")) return "warning"
  return "secondary"
}

// 记录深链:宿主监听 hashchange,切到该表模块并打开详情(platform/deepLink.js)。
function openRecord(slug, id) {
  window.location.hash = `#/${slug}/${id}`
}

// ---------------------------------------------------------------------------
// 值班工作台数据:待跟进事件 / 待审批 / 未关闭工单 / 今日工作流。
// 每块按调用者的模块授权决定是否取数;取数失败的块置 null(卡片隐藏),
// 不弹错误。计数用 limit=1 读 pageInfo.totalRows,不拉全表。
// ---------------------------------------------------------------------------

const OPEN_INCIDENT = "((处置状态,eq,待跟进)~or(处置状态,eq,跟进中))"
const REFRESH_MS = 60_000

function useWorkbench(apiClient, user) {
  const canIncident = hasModule(user, "table:secincident")
  const canTicket = hasModule(user, "tickets")
  const canWorkflow = hasModule(user, "workflow_viz")
  const [data, setData] = useState({ incidents: undefined, tickets: undefined, approvals: undefined, runs: undefined })
  const [loading, setLoading] = useState(false)
  const [updatedAt, setUpdatedAt] = useState(null)
  const seq = useRef(0)

  const load = useCallback(async () => {
    if (!apiClient) return
    const mine = ++seq.current
    setLoading(true)
    const count = (slug, where) =>
      apiClient
        .get(buildTablePath(slug, { limit: 1, where, fields: ["CreatedAt"] }))
        .then((r) => Number(r?.pageInfo?.totalRows) || 0)
    const rows = (resp) =>
      normalizeNocoRecords(resp).map((r) => ({ id: getRecordId(r), ...getRecordFields(r) }))
    const settle = (p) => p.catch(() => null)

    const incidents = !canIncident
      ? Promise.resolve(null)
      : settle(
          Promise.all([
            count("secincident", `(风险等级,eq,高)~and${OPEN_INCIDENT}`),
            count("secincident", OPEN_INCIDENT),
            count("secincident", `(风险等级,eq,中)~and${OPEN_INCIDENT}`),
            count("secincident", `(风险等级,eq,低)~and${OPEN_INCIDENT}`),
          ]).then(([high, open, mid, low]) => ({ high, open, mid, low })),
        )

    const tickets = !canTicket
      ? Promise.resolve(null)
      : settle(
          Promise.all([
            apiClient.get(
              buildTablePath("tickets", {
                limit: 5,
                sort: "-CreatedAt",
                where: "(状态,neq,已关闭)",
                fields: ["标题", "优先级", "状态", "负责人", "CreatedAt"],
              }),
            ),
            count("tickets", "(状态,neq,已关闭)~and(优先级,eq,高)"),
          ]).then(([open, high]) => ({
            list: rows(open),
            open: Number(open?.pageInfo?.totalRows) || 0,
            high,
          })),
        )

    const approvals = !canWorkflow
      ? Promise.resolve(null)
      : settle(
          apiClient
            .get("/api/v1/workflows/approvals")
            .then((r) => (Array.isArray(r) ? r : [])),
        )

    const today = fmtDate(new Date())
    const runs = !canWorkflow
      ? Promise.resolve(null)
      : settle(
          Promise.all([
            count("workflow_runs", `(CreatedAt,ge,exactDate,${today})`),
            count("workflow_runs", `(CreatedAt,ge,exactDate,${today})~and(status,eq,failed)`),
          ]).then(([total, failed]) => ({ total, failed })),
        )

    const [i, t, a, r] = await Promise.all([incidents, tickets, approvals, runs])
    if (mine !== seq.current) return
    setData({ incidents: i, tickets: t, approvals: a, runs: r })
    setUpdatedAt(new Date())
    setLoading(false)
  }, [apiClient, canIncident, canTicket, canWorkflow])

  // 60s 轮询(标签页在后台时跳过);审批进出队列由工作流事件流即时触发。
  useEffect(() => {
    load()
    const t = setInterval(() => {
      if (!document.hidden) load()
    }, REFRESH_MS)
    let debounce = null
    const unsubscribe = canWorkflow
      ? subscribeWorkflowEvents(() => {
          clearTimeout(debounce)
          debounce = setTimeout(load, 1500)
        })
      : () => {}
    return () => {
      clearInterval(t)
      clearTimeout(debounce)
      unsubscribe()
    }
  }, [load, canWorkflow])

  return { ...data, loading, updatedAt, reload: load }
}

export function OverviewModule({ currentUser, apiClient, onNavigate }) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(id)
  }, [])

  const user = currentUser || {}
  const username = user.nickname || user.username || "用户"
  const isAdmin = !!user.is_admin
  const role = isAdmin ? "管理员" : "普通用户"

  const dateStr = now.toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "long",
  })
  const timeStr = now.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })

  const wb = useWorkbench(apiClient, currentUser)
  const { incidents, tickets, approvals, runs } = wb
  const canSecOps = hasModule(currentUser, "table:secincident")
  const go = (id) => () => onNavigate?.(id)

  // Operation-cycle selection for the 安全运营 panel.
  // Recompute when the calendar day changes so the current cycle auto-rolls
  // over (e.g. across Saturday) without a page reload.
  const dayKey = now.toDateString()
  const cycles = useMemo(() => buildCycles(now), [dayKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const ordered = useMemo(() => cycles.slice().reverse(), [cycles]) // oldest → newest
  const [cycleIdx, setCycleIdx] = useState(0) // 0 = 本周期 (本周)
  const [viewStart, setViewStart] = useState(
    Math.max(0, CYCLE_COUNT - VISIBLE_CYCLES), // picker window defaults to newest end
  )
  const cycle = cycles[cycleIdx]
  const picker = { cycles, ordered, cycleIdx, setCycleIdx, viewStart, setViewStart }

  // 一句话结论:现在最该先看什么。
  const headline = (() => {
    const parts = []
    if (incidents?.high) parts.push(`${incidents.high} 起高危事件待跟进`)
    if (approvals?.length) parts.push(`${approvals.length} 项审批待处理`)
    if (tickets?.high) parts.push(`${tickets.high} 张高优先级工单未关闭`)
    if (runs?.failed) parts.push(`今日 ${runs.failed} 次工作流失败`)
    if (parts.length) return parts.join(" · ")
    if (wb.updatedAt) return "当前没有需要立即处理的事项"
    return ""
  })()

  const oldestApproval = (approvals || [])
    .map((a) => parseTs(a.created_at))
    .filter(Boolean)
    .sort((a, b) => a - b)[0]

  return (
    <div className="flex flex-col gap-6">
      {/* Welcome banner — greeting + 一句话结论 + 刷新 */}
      <Card className={cn(cardHover, "relative overflow-hidden border-0 bg-gradient-to-br from-muted via-muted to-muted/40")}>
        <CardContent className="flex flex-wrap items-center gap-x-3 gap-y-1 p-4 md:px-6">
          <h2 className="text-lg font-semibold tracking-tight">
            {greeting(now)}, {username}
          </h2>
          <Badge variant={isAdmin ? "default" : "secondary"}>{role}</Badge>
          <span className="text-sm text-muted-foreground">
            {dateStr} · {timeStr}
          </span>
          <div className="ml-auto flex items-center gap-2">
            {wb.updatedAt ? (
              <span className="text-xs text-muted-foreground tabular-nums">
                更新于 {wb.updatedAt.toLocaleTimeString("zh-CN", { hour12: false })}
              </span>
            ) : null}
            <IconButton
              color="gray"
              variant="ghost"
              size="md"
              disabled={wb.loading}
              onClick={wb.reload}
              aria-label="刷新"
            >
              <RefreshCw className={cn(wb.loading && "animate-spin")} />
            </IconButton>
          </div>
          {headline ? <p className="w-full text-sm">{headline}</p> : null}
        </CardContent>
      </Card>

      {/* 待办计数 — 每张卡点击进入对应模块 */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {incidents !== null ? (
          <KpiCard
            title="待跟进事件"
            icon={ShieldAlert}
            value={incidents?.open}
            alert={!!incidents?.high}
            description={
              incidents
                ? `高 ${incidents.high} · 中 ${incidents.mid} · 低 ${incidents.low}`
                : ""
            }
            onClick={go("table:secincident")}
          />
        ) : null}
        {approvals !== null ? (
          <KpiCard
            title="待审批"
            icon={Stamp}
            value={approvals?.length}
            alert={!!approvals?.length}
            description={
              approvals
                ? approvals.length
                  ? `最早一项等待自 ${timeAgo(oldestApproval, now) || "—"}`
                  : "审批队列为空"
                : ""
            }
            onClick={go("workflow_viz")}
          />
        ) : null}
        {tickets !== null ? (
          <KpiCard
            title="未关闭工单"
            icon={ClipboardList}
            value={tickets?.open}
            alert={!!tickets?.high}
            description={tickets ? `其中高优先级 ${tickets.high}` : ""}
            onClick={go("tickets")}
          />
        ) : null}
        {runs !== null ? (
          <KpiCard
            title="今日工作流"
            icon={GitBranch}
            value={runs?.total}
            alert={!!runs?.failed}
            description={runs ? (runs.failed ? `失败 ${runs.failed} 次` : "无失败") : ""}
            onClick={go(hasModule(currentUser, "health") ? "health" : "workflow_viz")}
          />
        ) : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <div className="flex min-w-0 flex-col gap-6">
          {approvals !== null ? (
            <ApprovalsCard approvals={approvals} now={now} onMore={go("workflow_viz")} />
          ) : null}
          {tickets !== null ? (
            <TicketsCard tickets={tickets} now={now} onMore={go("tickets")} />
          ) : null}
        </div>

        {canSecOps ? (
          <div className="min-w-0">
            <SecOpsPanel
              apiClient={apiClient}
              cycle={cycle}
              picker={picker}
              canLogs={hasModule(currentUser, "logs")}
            />
          </div>
        ) : null}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// 待办列表卡片
// ---------------------------------------------------------------------------

function ListCard({ title, count, onMore, moreLabel = "查看全部", children }) {
  return (
    <Card className={cardHover}>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            {title}
            {count ? <Badge variant="secondary">{count}</Badge> : null}
          </CardTitle>
          {onMore ? (
            <Button size="sm" variant="ghost" onClick={onMore}>
              {moreLabel}
              <ArrowRight data-icon="inline-end" />
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-1 px-3">{children}</CardContent>
    </Card>
  )
}

function Row({ onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        rowHover,
        "flex w-full cursor-pointer flex-col gap-1 rounded-md px-3 py-2 text-left transition-shadow",
      )}
    >
      {children}
    </button>
  )
}

function ListSkeleton() {
  return (
    <div className="flex flex-col gap-2 px-3 pb-1">
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
    </div>
  )
}

function ApprovalsCard({ approvals, now, onMore }) {
  return (
    <ListCard title="待审批" count={approvals?.length} onMore={onMore} moreLabel="WorkFlow">
      {approvals === undefined ? (
        <ListSkeleton />
      ) : approvals.length === 0 ? (
        <Empty className="py-6">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ShieldCheck />
            </EmptyMedia>
            <EmptyTitle>没有待审批</EmptyTitle>
            <EmptyDescription>工作流发起的审批都已处理。</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          {approvals.slice(0, 8).map((a) => (
            <Row key={a.run_id} onClick={onMore}>
              <span className="line-clamp-1 text-sm font-medium" title={a.title}>
                {a.title || "工作流审批"}
              </span>
              {a.description ? (
                <span className="line-clamp-2 text-xs text-muted-foreground">{a.description}</span>
              ) : null}
              <div className="flex gap-x-3 text-xs text-muted-foreground">
                {a.workflow ? <span className="line-clamp-1">{a.workflow}</span> : null}
                <span className="tabular-nums">运行 #{a.run_id}</span>
                <span className="ml-auto shrink-0">{timeAgo(parseTs(a.created_at), now)}</span>
              </div>
            </Row>
          ))}
          {approvals.length > 8 ? (
            <p className="px-3 pt-1 text-xs text-muted-foreground">
              还有 {approvals.length - 8} 项未列出。
            </p>
          ) : null}
          <p className="px-3 pt-1 text-xs text-muted-foreground">
            在右上角审批铃铛里通过或驳回。
          </p>
        </>
      )}
    </ListCard>
  )
}

function TicketsCard({ tickets, now, onMore }) {
  return (
    <ListCard title="未关闭工单" count={tickets?.open} onMore={onMore} moreLabel="工单">
      {tickets === undefined ? (
        <ListSkeleton />
      ) : tickets.list.length === 0 ? (
        <p className="px-3 pb-2 text-xs text-muted-foreground">没有未关闭的工单。</p>
      ) : (
        tickets.list.map((t) => (
          <Row key={t.id} onClick={onMore}>
            <div className="flex items-center gap-2">
              <Badge variant={riskVariant(t.优先级)} className="shrink-0">
                {t.优先级 || "—"}
              </Badge>
              <span className="line-clamp-1 flex-1 text-sm font-medium" title={t.标题}>
                {t.标题 || "(无标题)"}
              </span>
              <Badge variant="outline" className="shrink-0">
                {t.状态}
              </Badge>
            </div>
            <div className="flex gap-x-3 text-xs text-muted-foreground">
              <span className="tabular-nums">#{t.id}</span>
              {t.负责人 ? <span>负责人 {t.负责人}</span> : null}
              <span className="ml-auto shrink-0">创建于 {timeAgo(parseTs(t.CreatedAt), now)}</span>
            </div>
          </Row>
        ))
      )}
    </ListCard>
  )
}

// ---------------------------------------------------------------------------
// 安全运营 panel — 口径与平台技能 soc-weekly-report(安全运营周报)一致:
//   告警     = 日志平台该产品线在周期内的原始告警条数(/api/v1/logs/stats)
//   深入跟进 = 周期内按 CreatedAt 创建的 secincident 记录数,不限处置状态
//   安全事件 = 其中 处置状态 严格等于「已处置」的记录
// 天擎合并 天擎/EDR/系统防护/病毒查杀 来源;ITDR 不展示深入跟进。
// 查询失败显示「—」,不当作 0。技能要求的「同一实际事件多条记录合并」需要
// 人/AI 核对,这里按记录数给出,仅作周报的取数参考。
// ---------------------------------------------------------------------------

const DISPOSED = "已处置"
const PRODUCT_LINES = [
  { key: "skylar", label: "天擎", sub: "终端安全", logType: "天擎", sources: ["天擎", "EDR", "系统防护", "病毒查杀"], followup: true },
  { key: "skyeye", label: "天眼", sub: "内网流量安全", logType: "天眼", sources: ["天眼"], followup: true },
  { key: "itdr", label: "ITDR", sub: "域安全", logType: "ITDR", sources: ["ITDR", "域安全"], followup: false },
  { key: "mail", label: "邮件安全网关", sub: "", logApp: "mailgw", sources: ["邮件安全网关"], followup: true },
]
const DEFAULT_LOG_RETENTION_DAYS = 30
const num = (n) => (n == null ? "—" : Number(n).toLocaleString("en-US"))

// 周期内创建的全部安全事件(翻页取全,上限 2000 条)。
async function fetchCycleIncidents(apiClient, cycle) {
  const out = []
  for (let page = 1; page <= 4; page++) {
    const resp = await apiClient.get(
      buildTablePath("secincident", {
        limit: 500,
        page,
        sort: "-CreatedAt",
        where: whereForCycle(cycle, "CreatedAt"),
        fields: ["CreatedAt", "标题", "来源", "处置状态", "涉事资产", "责任员工", "前台公司"],
      }),
    )
    const recs = normalizeNocoRecords(resp)
    for (const r of recs) out.push({ _id: getRecordId(r), ...getRecordFields(r) })
    if (recs.length < 500) break
  }
  return out
}

function SecOpsPanel({ apiClient, cycle, picker, canLogs }) {
  const { cycles, ordered, cycleIdx, setCycleIdx, viewStart, setViewStart } =
    picker
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [incidents, setIncidents] = useState([])
  // 日志平台告警数:{ byType: Map, mail: n } | null(无权限/失败/超出保留期)
  const [logs, setLogs] = useState(null)
  const [logsNote, setLogsNote] = useState("")

  const winStart = cycle.start.getTime()
  const winEnd = cycle.end.getTime()

  useEffect(() => {
    if (!apiClient) return
    let cancelled = false
    setLoading(true)
    setError("")

    const range = `from=${encodeURIComponent(cycle.start.toISOString())}&to=${encodeURIComponent(cycle.end.toISOString())}`
    const loadLogs = async () => {
      if (!canLogs) return { logs: null, note: "无日志检索权限,告警数未统计" }
      try {
        const src = await apiClient.get("/api/v1/logs/sources").catch(() => null)
        const keep = Number(src?.global_retention_days) || DEFAULT_LOG_RETENTION_DAYS
        if (winStart < Date.now() - keep * 86400_000) {
          return { logs: null, note: `该周期已超出日志保留期(${keep} 天),告警数不可得` }
        }
        const [all, mail] = await Promise.all([
          apiClient.get(`/api/v1/logs/stats?${range}`),
          apiClient.get(`/api/v1/logs/stats?${range}&app=mailgw`),
        ])
        const byType = new Map((all?.source_types || []).map((x) => [x.key, x.count]))
        return { logs: { byType, mail: Number(mail?.total) || 0 }, note: "" }
      } catch {
        return { logs: null, note: "日志平台查询失败,告警数未统计" }
      }
    }

    Promise.all([fetchCycleIncidents(apiClient, cycle), loadLogs()])
      .then(([inc, lg]) => {
        if (cancelled) return
        setIncidents(inc)
        setLogs(lg.logs)
        setLogsNote(lg.note)
      })
      .catch((e) => {
        if (!cancelled) setError(e?.message || "加载失败")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [apiClient, winStart, winEnd, canLogs]) // eslint-disable-line react-hooks/exhaustive-deps

  // CreatedAt 存 UTC、周期按本地时间,服务端窗口放宽一天,这里精确裁剪。
  const windowIncidents = useMemo(
    () =>
      incidents.filter((f) => {
        const t = parseTs(f.CreatedAt)
        if (!t) return false
        const ms = t.getTime()
        return ms >= winStart && ms <= winEnd
      }),
    [incidents, winStart, winEnd],
  )

  const lines = useMemo(
    () =>
      PRODUCT_LINES.map((line) => {
        const mine = windowIncidents.filter((f) =>
          line.sources.includes(String(f.来源 || "").trim()),
        )
        const alerts = !logs
          ? null
          : line.logApp
            ? logs.mail
            : logs.byType.get(line.logType) || 0
        return {
          ...line,
          alerts,
          followed: mine.length,
          disposed: mine.filter((f) => String(f.处置状态 || "").trim() === DISPOSED).length,
        }
      }),
    [windowIncidents, logs],
  )

  // 未归入四条产品线的来源(新来源上线时提醒口径需要补)。
  const otherCount = useMemo(() => {
    const known = new Set(PRODUCT_LINES.flatMap((l) => l.sources))
    return windowIncidents.filter((f) => !known.has(String(f.来源 || "").trim())).length
  }, [windowIncidents])

  // 事件摘要只展示已处置事件。
  const disposedEvents = useMemo(
    () => windowIncidents.filter((f) => String(f.处置状态 || "").trim() === DISPOSED),
    [windowIncidents],
  )

  return (
    <Card className={cn(cardHover, "h-full")}>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="text-base">安全运营</CardTitle>
          {/* Cycle picker — 3 chips fixed on the right, arrows scroll the rest.
              Each cycle: Sat 00:00 → Fri 23:59. */}
          <div className="flex items-center gap-1">
            <IconButton
              color="gray"
              variant="ghost"
              size="md"
              disabled={viewStart === 0}
              onClick={() => setViewStart((v) => Math.max(0, v - 1))}
              aria-label="较早周期"
            >
              <ChevronLeft />
            </IconButton>
            <div className="flex items-center gap-1.5">
              {ordered
                .slice(viewStart, viewStart + VISIBLE_CYCLES)
                .map((c) => {
                  const i = cycles.indexOf(c)
                  return (
                    <Button
                      key={c.start.getTime()}
                      size="sm"
                      variant={i === cycleIdx ? "default" : "outline"}
                      className="w-24 shrink-0 tabular-nums"
                      onClick={() => setCycleIdx(i)}
                    >
                      {cycleLabel(c)}
                    </Button>
                  )
                })}
            </div>
            <IconButton
              color="gray"
              variant="ghost"
              size="md"
              disabled={viewStart + VISIBLE_CYCLES >= ordered.length}
              onClick={() =>
                setViewStart((v) =>
                  Math.min(ordered.length - VISIBLE_CYCLES, v + 1),
                )
              }
              aria-label="较新周期"
            >
              <ChevronRight />
            </IconButton>
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {loading ? (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : error ? (
          <p className="text-sm text-destructive">{error}</p>
        ) : (
          <>
            {/* 1. 各产品线:告警 / 深入跟进 / 安全事件 */}
            <section className="flex flex-col gap-2">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>产品线</TableHead>
                    <TableHead className="text-right">告警</TableHead>
                    <TableHead className="text-right">深入跟进</TableHead>
                    <TableHead className="text-right">安全事件</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lines.map((l) => (
                    <TableRow key={l.key}>
                      <TableCell>
                        <span className="font-medium">{l.label}</span>
                        {l.sub ? (
                          <span className="ml-1.5 text-xs text-muted-foreground">{l.sub}</span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{num(l.alerts)}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {l.followup ? num(l.followed) : "—"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-medium">
                        {num(l.disposed)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <p className="text-xs text-muted-foreground">
                口径同「安全运营周报」技能:告警=日志平台原始告警;深入跟进=周期内创建的安全事件;安全事件=其中处置状态为「已处置」。
                {logsNote ? ` ${logsNote}。` : ""}
                {otherCount ? ` 另有 ${otherCount} 条其他来源的事件未计入。` : ""}
              </p>
            </section>

            <Separator />

            {/* 2. 已处置事件(周报事件摘要的素材) */}
            <section className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-medium">已处置事件</h4>
                <Badge variant="secondary">{disposedEvents.length}</Badge>
              </div>
              {disposedEvents.length === 0 ? (
                <Empty className="py-6">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <Inbox />
                    </EmptyMedia>
                    <EmptyTitle>暂无已处置事件</EmptyTitle>
                    <EmptyDescription>
                      周期内创建的安全事件里,还没有处置状态为「已处置」的。
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <ul className="flex flex-col gap-1">
                  {disposedEvents.map((f, i) => (
                    <li key={f._id ?? i}>
                      <Row onClick={() => openRecord("secincident", f._id)}>
                        <div className="flex items-start justify-between gap-2">
                          <span className="line-clamp-1 text-sm font-medium" title={f.标题}>
                            {f.标题 || "(无标题)"}
                          </span>
                          {f.来源 ? (
                            <Badge variant="outline" className="shrink-0">
                              {f.来源}
                            </Badge>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                          <span className="tabular-nums">#{f._id}</span>
                          {f.前台公司 && f.前台公司 !== "-" ? <span>{f.前台公司}</span> : null}
                          {f.涉事资产 && f.涉事资产 !== "-" ? (
                            <span className="line-clamp-1 max-w-64">资产 {f.涉事资产}</span>
                          ) : null}
                          {f.责任员工 && f.责任员工 !== "-" ? (
                            <span>责任人 {f.责任员工}</span>
                          ) : null}
                        </div>
                      </Row>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </CardContent>
    </Card>
  )
}

// 待办计数卡:整卡可点;alert=该项有需要优先处理的内容(数值用 destructive 语义色)。
function KpiCard({ title, value, description, icon: Icon, alert, onClick }) {
  return (
    <Card
      className={cn(cardHover, "cursor-pointer")}
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          onClick?.()
        }
      }}
    >
      <CardContent className="flex flex-col gap-2 p-5">
        <div className="flex items-start justify-between">
          <span className="text-xs text-muted-foreground">{title}</span>
          <div className="flex size-8 items-center justify-center rounded-md bg-primary/10 text-primary">
            <Icon className="size-4" />
          </div>
        </div>
        {value === undefined ? (
          <Skeleton className="h-8 w-16" />
        ) : (
          <span
            className={cn(
              "text-2xl font-semibold tabular-nums tracking-tight",
              alert && "text-destructive",
            )}
          >
            {value}
          </span>
        )}
        <p className="min-h-4 text-xs text-muted-foreground">{description}</p>
      </CardContent>
    </Card>
  )
}

export default OverviewModule
