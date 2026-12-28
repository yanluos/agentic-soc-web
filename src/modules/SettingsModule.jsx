import { useState } from "react"
import { NotificationChannelsCards } from "@/modules/NotificationSettings.jsx"
import { SectionFormEditor } from "@/platform/SettingsForm.jsx"
import { Save } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { cardHover } from "@/lib/styles"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"

// Sections managed through the generic settings API (soc-server persists all of
// these in the app_settings DB table). `hot` marks sections whose edits take
// effect without a restart; the rest are DB-managed but applied at startup.
// `cat` assigns each section to a settings sidebar module.
//
// Plugin-owned sections (probe/feilian/tianqing/intel/scan/…/appia) are edited
// on the 插件管理 page under their plugin — only the platform-level sections
// remain here. The core notification channels (SMTP/钉钉) render as structured
// cards below (NotificationChannelsCards).
const CONFIG_SECTIONS = [
  {
    key: "network",
    cat: "proxy",
    title: "网络代理",
    desc: "出站 SOCKS5 代理与内网出站白名单。代理地址改后需重启生效；白名单即时生效。",
    hot: false,
    fields: [
      { key: "proxy_url", label: "出站代理地址", placeholder: "socks5://host:port", help: "通知、情报等出站调用使用的 SOCKS5 代理；留空为直连。改后需重启。", wide: true },
      {
        key: "outbound_allow",
        label: "内网出站白名单",
        type: "list",
        placeholder: "如 10.0.0.0/8、172.28.14.203、gw.corp.local、.appia.vip",
        help: "用户填写的 URL（AI 网关地址、外部 MCP 服务器）默认不能访问回环/内网地址，命中这里才放行：CIDR、单个 IP、主机名或「.后缀」域名。链路本地与云元数据地址始终拒绝。即时生效。",
      },
    ],
  },
  {
    key: "workflow",
    cat: "other",
    title: "工作流运行参数",
    desc: "预算上限、对外 MCP 令牌、审批链接域名、运行记录保留期等。改后需重启生效。",
    hot: false,
    fields: [
      { key: "enabled", label: "启用工作流引擎", type: "bool", help: "关闭后运行器与工作流路由都不启动。", wide: true },
      { key: "public_base_url", label: "平台对外地址", placeholder: "https://soc.example.com", help: "审批卡片里的一键链接、消息中的事件深链都用它拼接，必须是用户浏览器能访问到的地址。", wide: true },
      { key: "max_workers", label: "并发运行数上限", type: "number", min: 1, help: "同时执行的工作流运行数。" },
      { key: "poll_interval", label: "运行器轮询间隔", type: "duration", help: "多久扫描一次待执行的运行。" },
      { key: "default_max_llm_calls", label: "单次运行 LLM 调用上限", type: "number", min: 0, unit: "次", help: "定义未自带预算时使用。" },
      { key: "default_max_tokens", label: "单次运行 Token 上限", type: "number", min: 0, unit: "tokens", help: "定义未自带预算时使用。" },
      { key: "run_retention_days", label: "运行记录保留", type: "number", min: 0, unit: "天", optional: true, placeholder: "90", help: "已结束的运行超过该天数后由每日清理删除；留空 = 90，0 = 永久保留，最小 7。" },
      { key: "noop_run_retention_days", label: "空转运行保留", type: "number", min: 0, unit: "天", optional: true, placeholder: "7", help: "未调用 LLM 的成功运行（调度/同步心跳）保留天数；留空 = 7，0 = 永久保留。" },
      { key: "external_mcp_token", label: "对外 MCP 令牌", type: "secret", help: "第三方系统访问 /mcp/tools 的静态凭据；未配置则该端点关闭。", wide: true },
      {
        key: "external_mcp_tools",
        label: "对外 MCP 额外开放的工具",
        type: "list",
        placeholder: "工具名，如 send_notification",
        suggestions: [{ value: "*", label: "全部工具" }],
        help: "留空 = 只开放无副作用的只读工具；有副作用的工具必须在此逐个列出，「*」表示全部开放。",
      },
      { key: "analyze_model", label: "analyze 步骤模型", help: "覆盖 analyze 步骤使用的模型名；留空沿用默认模型。", advanced: true },
      { key: "def_table_slug", label: "定义表 slug", advanced: true },
      { key: "run_table_slug", label: "运行表 slug", advanced: true },
      { key: "step_table_slug", label: "步骤表 slug", advanced: true },
    ],
  },
]

// sectionsFor returns the core config sections belonging to a settings category.
function useSectionsFor(cat) {
  return CONFIG_SECTIONS.filter((s) => s.cat === cat)
}

// 系统代理 — outbound SOCKS5 proxy.
export function SettingsProxyModule({ apiClient, setError }) {
  return (
    <div className="flex flex-col gap-4">
      {useSectionsFor("proxy").map((s) => (
        <SectionEditorCard key={s.key} section={s} apiClient={apiClient} setError={setError} />
      ))}
    </div>
  )
}

// 其他设置 — client-local connection settings, the core notification channels
// (SMTP/钉钉) and the workflow runtime params.
export function SettingsOtherModule({ apiBase, apiKey, onChange, apiClient, setError }) {
  return (
    <div className="flex flex-col gap-4">
      <FrontendSettingsCard apiBase={apiBase} apiKey={apiKey} onChange={onChange} />
      <NotificationChannelsCards apiClient={apiClient} setError={setError} />
      {useSectionsFor("other").map((s) => (
        <SectionEditorCard key={s.key} section={s} apiClient={apiClient} setError={setError} />
      ))}
    </div>
  )
}

// SectionEditorCard edits one app_settings section as a structured form
// (platform/SettingsForm). Secrets are write-only: blank keeps the stored value.
function SectionEditorCard({ section, apiClient, setError }) {
  return (
    <Card className={cardHover}>
      <CardHeader>
        <div className="flex items-center gap-2">
          <CardTitle>{section.title}</CardTitle>
          <Badge variant={section.hot ? "default" : "secondary"}>
            {section.hot ? "热生效" : "重启生效"}
          </Badge>
        </div>
        <CardDescription>{section.desc}</CardDescription>
      </CardHeader>
      <CardContent>
        <SectionFormEditor
          sectionKey={section.key}
          title={section.title}
          fields={section.fields}
          apiClient={apiClient}
          setError={setError}
        />
      </CardContent>
    </Card>
  )
}

// ── client-only connection settings (unchanged) ──────────────────────────────
function FrontendSettingsCard({ apiBase, apiKey, onChange }) {
  const [localBase, setLocalBase] = useState(apiBase || "")
  const [localKey, setLocalKey] = useState(apiKey || "")

  function handleSave(e) {
    e.preventDefault()
    onChange({ apiBase: localBase.trim(), apiKey: localKey.trim() })
    toast.success("设置已保存到本地")
  }

  return (
    <Card className={cardHover}>
      <CardHeader>
        <CardTitle>前端连接设置</CardTitle>
        <CardDescription>仅保存到本地浏览器状态,不会写入后端</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSave} className="flex flex-col gap-4">
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="apiBase">API base URL</FieldLabel>
              <Input
                id="apiBase"
                value={localBase}
                onChange={(e) => setLocalBase(e.target.value)}
                placeholder="留空走 Vite 代理,或填写完整 http(s)://host:port"
              />
              <FieldDescription>
                默认走 Vite 代理(同源 127.0.0.1:9200)。如需直连 soc-server,
                填写 <code>http://localhost:8080</code>。
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="apiKey">X-API-Key (可选)</FieldLabel>
              <Input
                id="apiKey"
                value={localKey}
                onChange={(e) => setLocalKey(e.target.value)}
                placeholder="仅在不使用 JWT 时填写"
                autoComplete="off"
              />
              <FieldDescription>
                拥有 Bearer token 时优先使用 token;X-API-Key 仅在无 token 时发送。
              </FieldDescription>
            </Field>
          </FieldGroup>
          <Alert>
            <AlertDescription>
              修改后需刷新页面生效,因为 <code>apiClient</code> 只在 mount 和
              <code>currentUser</code> 变化时重建。
            </AlertDescription>
          </Alert>
          <Button type="submit" className="self-start">
            <Save data-icon="inline-start" />
            保存
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}
