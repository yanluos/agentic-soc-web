// 案件会话（2026-11-06，案件闭环三期）：安全事件详情右栏的第二个视图。一条事件
// 一个共享会话（soc-ai /agent/cases/{id}/session|chat），所有有助手 + 安全事件权限
// 的值班人员看到同一份对话，用户消息带发言人。每轮后端实时注入案件快照（字段/
// 案件纪要/关联对象/最近时间线），AI 用 secincident_case_note 把结论与纪要写回
// 事件——所以写回后调用 onWroteBack 让时间线重拉。
//
// 2026-12-28 起本插件**没有自己的聊天界面和设置面板**：消息流、输入区、附件、
// 设置摘要用平台 SDK 注册的 AssistantChatPane，设置用 AssistantSessionSettings
// （即 AI 助手个人会话的那一套，见 src/platform/index.js 与
// modules/assistant/ChatPane.jsx 的 `chat` 约定）。这个文件只做一件事：把案件会话
// 的后端路由适配成那份 `chat` 对象——
//   回合     caseChatStore（关掉对话框回合继续跑）
//   设置     PATCH /agent/cases/{id}/session（共享：对所有值班人员生效；审批固定
//            逐次确认；回答进行中不可改）
//   附件     /agent/upload，sessionId=case-<id>（后端只接受本人对本案件的上传）
// 助手界面或设置项有改动时这里自动跟上；需要新能力就加在 ChatPane/SessionSettings，
// 不要在插件里再写一份。齿轮经 settingsSlot portal 到宿主右上角（事件详情右栏头部），
// 没给插槽时落在输入区右端。

import { useCallback, useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { toast } from "sonner"
import { Bot, Pin, RefreshCw } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Spinner } from "@/components/ui/spinner"
import {
  AssistantChatPane,
  AssistantSessionSettings,
  IconButton,
  MAX_SESSION_TURNS,
  hasModule,
} from "@/platform"
import { authHeaders, decodeToken, getStoredToken } from "@/lib/jwt.js"
import {
  mountCase,
  releaseTurn,
  startTurn,
  stopTurn,
  useCaseTurn,
  decideApproval,
} from "./caseChatStore.js"

const MAX_UPLOAD = 50 * 1024 * 1024

const QUICK_PROMPTS = [
  "总结这个案件的现状、已确认的事实和下一步",
  "自上次跟进以来，日志里还有新的相关命中吗？",
  "起草一段发给责任人的处置说明",
]

// canUseCaseChat: the routes need BOTH assistant and table:secincident.
export function canUseCaseChat() {
  const user = decodeToken(getStoredToken())
  return hasModule(user, "assistant") && hasModule(user, "table:secincident")
}

const NO_SETTINGS = {
  engine: "pi",
  model: "",
  effort: "medium",
  maxTurns: 0,
  instructions: "",
}

// A session header (GET or PATCH reply) → this component's settings state.
function settingsOf(d) {
  return {
    engine: d?.engine || "pi",
    model: d?.model || "",
    effort: d?.effort || "medium",
    maxTurns: d?.max_turns || 0,
    instructions: d?.instructions || "",
  }
}

export function CaseChat({ incidentId, title, onWroteBack, settingsSlot }) {
  const [serverMessages, setMessages] = useState([])
  const [loading, setLoading] = useState(true)
  // The turn lives in caseChatStore, not here: closing the dialog keeps it
  // running (and the backend finishes it even if the tab goes away).
  const turn = useCaseTurn(incidentId)
  const streaming = !!turn?.streaming
  const messages = turn ? turn.messages : serverMessages
  const [remoteBusy, setRemoteBusy] = useState(false)
  // The shared session's settings, as the server holds them.
  const [cfg, setCfg] = useState(NO_SETTINGS)
  const [models, setModels] = useState([])
  const [attachments, setAttachments] = useState([])
  const [uploading, setUploading] = useState(false)
  const claims = decodeToken(getStoredToken())
  const me = claims?.nickname || claims?.username || ""

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const resp = await fetch(`/agent/cases/${incidentId}/session`, {
        headers: authHeaders(),
      })
      if (!resp.ok) throw new Error((await resp.text()) || `${resp.status}`)
      const data = await resp.json()
      setMessages(data.displayMessages || [])
      setRemoteBusy(!!data.busy)
      setCfg(settingsOf(data))
    } catch (err) {
      toast.error(`读取案件会话失败：${err.message}`)
    } finally {
      setLoading(false)
    }
  }, [incidentId])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    fetch("/agent/models", { headers: authHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setModels(Array.isArray(d?.models) ? d.models : []))
      .catch(() => {})
  }, [])

  // Every setting lives on the shared session (PATCH …/session); the reply
  // carries the session's settings as they now stand.
  const patch = async (body) => {
    try {
      const resp = await fetch(`/agent/cases/${incidentId}/session`, {
        method: "PATCH",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      if (!resp.ok) throw new Error((await resp.text()) || `${resp.status}`)
      setCfg(settingsOf(await resp.json()))
    } catch (err) {
      toast.error(`保存会话设置失败：${err.message}`)
      throw err
    }
  }

  // The settings half of the `chat` object, pointed at this case session.
  const settings = {
    activeId: incidentId,
    models,
    sessionEngine: cfg.engine,
    sessionModel: cfg.model,
    sessionEffort: cfg.effort,
    sessionConfirm: "ask",
    sessionMaxTurns: cfg.maxTurns,
    sessionInstructions: cfg.instructions,
    setSessionEngine: (v) =>
      v === cfg.engine ? Promise.resolve() : patch({ engine: v }),
    setSessionModel: (v) => patch({ model: v || "" }),
    setSessionEffort: (v) => patch({ effort: v }),
    setSessionMaxTurns: (v) => {
      const n = Math.floor(Number(v))
      const next = Number.isFinite(n) && n > 0 ? Math.min(n, MAX_SESSION_TURNS) : 0
      return next === cfg.maxTurns ? Promise.resolve() : patch({ max_turns: next })
    },
    setSessionInstructions: (v) => {
      const next = (v || "").trim()
      return next === cfg.instructions
        ? Promise.resolve()
        : patch({ instructions: next })
    },
  }

  const addFiles = async (files) => {
    setUploading(true)
    for (const file of files) {
      if (file.size > MAX_UPLOAD) {
        toast.error(`${file.name} 超过 50MB`)
        continue
      }
      try {
        const fd = new FormData()
        fd.append("file", file)
        fd.append("sessionId", `case-${incidentId}`)
        const resp = await fetch("/agent/upload", {
          method: "POST",
          headers: authHeaders(),
          body: fd,
        })
        if (!resp.ok) throw new Error((await resp.text()) || `${resp.status}`)
        const d = await resp.json()
        setAttachments((a) => [
          ...a,
          { name: d.name || file.name, path: d.path },
        ])
      } catch (err) {
        toast.error(`上传 ${file.name} 失败：${err.message}`)
      }
    }
    setUploading(false)
  }

  // Someone else is mid-turn: poll until their answer lands.
  useEffect(() => {
    if (!remoteBusy || streaming) return
    const t = setTimeout(load, 2000)
    return () => clearTimeout(t)
  }, [remoteBusy, streaming, load])

  // Register this dialog with the store (clears this incident's 「AI 已回复」
  // notice; a closed dialog with nothing in flight releases its turn state).
  useEffect(() => mountCase(incidentId), [incidentId])

  // Our own turn finished while the dialog is open: reload the persisted
  // transcript, then drop the store copy.
  const wroteBackRef = useRef(onWroteBack)
  wroteBackRef.current = onWroteBack
  const finished = !!turn && !turn.streaming
  const wrote = !!turn?.wrote
  useEffect(() => {
    if (!finished) return
    load().then(() => {
      if (wrote) wroteBackRef.current?.()
      releaseTurn(incidentId)
    })
  }, [finished, wrote, load, incidentId])

  // ChatPane owns the text being typed; it hands over the trimmed message.
  const send = (text) => {
    const typed = String(text || "").trim()
    if ((!typed && attachments.length === 0) || streaming) return
    // The shared transcript names the files (others see what was attached);
    // the path lets the agent Read binaries the inline file context skips.
    const files = attachments
    const message = files.length
      ? `${typed || "请分析附件"}\n\n📎 附件：${files.map((f) => `${f.name}（${f.path}）`).join("、")}`
      : typed
    setAttachments([])
    startTurn(incidentId, {
      title,
      base: serverMessages,
      message,
      author: me,
      body: { filePaths: files.map((f) => f.path) },
    })
  }

  const busy = streaming || remoteBusy

  // The `chat` object the platform's assistant pane and settings panel read.
  const chat = {
    ...settings,
    messages,
    streaming: busy,
    attachments,
    uploading,
    contextTokens: 0,
    contextWindow: 0,
    sendMessage: send,
    stop: () => stopTurn(incidentId).then(load),
    decide: (callId, approve) => decideApproval(incidentId, callId, approve),
    addFiles: (files) => addFiles(Array.from(files)),
    addPastedFiles: (files) => addFiles(Array.from(files)),
    removeAttachment: (i) => setAttachments((l) => l.filter((_, j) => j !== i)),
  }

  // The gear sits at the host's top right when it gives a slot (the incident
  // dialog's pane header), else at the composer's right end.
  const gear = (
    <AssistantSessionSettings
      chat={chat}
      shared
      disabled={busy}
      size={settingsSlot ? "sm" : "xs"}
    />
  )
  const lastMsg = messages[messages.length - 1]

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {settingsSlot ? createPortal(gear, settingsSlot) : null}
      <AssistantChatPane
        chat={chat}
        shared
        loading={loading}
        streamClassName="pr-1"
        placeholder="就本事件提问或下达处置意见（Enter 发送，Shift+Enter 换行，可粘贴文件）"
        hint="可粘贴或拖入文件"
        notice={
          remoteBusy && !streaming ? (
            <p className="flex items-center gap-1 text-muted-foreground">
              <Spinner className="size-3" />
              AI 正在回答（他人发起或页面刷新前发起），完成后自动刷新…
            </p>
          ) : null
        }
        actions={
          <>
            {settingsSlot ? null : gear}
            <IconButton
              color="gray"
              variant="ghost"
              size="xs"
              aria-label="刷新会话"
              onClick={load}
              disabled={busy}
            >
              <RefreshCw />
            </IconButton>
          </>
        }
        empty={(sendText) => (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Bot />
              </EmptyMedia>
              <EmptyTitle>案件会话</EmptyTitle>
              <EmptyDescription>
                与 AI 围绕本事件协作研判。会话由所有值班人员共享，AI
                每轮都会读取最新的案件纪要、关联工单/应急/封禁与时间线；确认的结论可让它记入时间线。
              </EmptyDescription>
            </EmptyHeader>
            <div className="flex flex-wrap justify-center gap-2">
              {QUICK_PROMPTS.map((p) => (
                <Button
                  key={p}
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => sendText(p)}
                >
                  {p}
                </Button>
              ))}
            </div>
          </Empty>
        )}
        afterMessages={(sendText) =>
          !busy && lastMsg?.role === "assistant" && lastMsg?.text ? (
            <li className="flex justify-start">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="text-muted-foreground"
                title="AI 平时自行判断哪些内容写回事件；这里可以要求它把上一条回答里值得沉淀的内容记入时间线/案件纪要"
                onClick={() =>
                  sendText(
                    "【记入案件】请把你上一条回答中值得沉淀的结论记入案件时间线，必要时更新案件纪要。"
                  )
                }
              >
                <Pin />
                记入案件
              </Button>
            </li>
          ) : null
        }
      />
    </div>
  )
}

export default CaseChat
