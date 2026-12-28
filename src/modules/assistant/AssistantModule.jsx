// AI 助手 — full-page workbench (sidebar module "assistant").
// Three panes: session rail | chat stream | activity inspector.
// The chat stream + composer are ChatPane.jsx (also what plugins embed via
// the platform SDK); ChatMessage/ToolCallCard are shared with FloatingAi,
// and talks to the same /agent/* backend (agent-core container underneath).

import { useState } from "react"
import {
  Bot,
  Sparkles,
  Plus,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Activity,
  BookOpen,
} from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { ConfirmDeleteButton } from "@/components/ConfirmDeleteButton.jsx"
import { IconButton } from "@/components/IconButton.jsx"
import { InlineRename } from "@/components/InlineRename.jsx"
import { Spinner } from "@/components/ui/spinner"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Card, CardContent } from "@/components/ui/card"
import { cardHover } from "@/lib/styles"
import {
  RailBody,
  RailCard,
  RailHeader,
  RailList,
  RailMessage,
  RailRow,
} from "@/components/ListRail.jsx"
import { cn } from "@/lib/utils.js"

import { useAgentChat } from "./useAgentChat.js"
import { ChatPane } from "./ChatPane.jsx"
import { ApprovalCard, ToolCallCard, pairToolCalls } from "./ToolCallCard.jsx"
import { SessionSettings } from "./SessionSettings.jsx"

const SUGGESTIONS = [
  "查询最近 10 条未处置的安全事件并总结",
  "查一下 IP 10.4.129.26 是谁在用",
  "帮我建一个每天 8 点自动研判安全告警的工作流",
]

export function AssistantModule({ onAction }) {
  // Shared store — the stream keeps running when this page unmounts.
  const chat = useAgentChat({ onAction, surface: "workbench" })
  const [showSessions, setShowSessions] = useState(true)
  const [showActivity, setShowActivity] = useState(true)
  const [dragOver, setDragOver] = useState(false)
  const [renaming, setRenaming] = useState(null) // session id being renamed in place

  const lastAssistant = [...chat.messages]
    .reverse()
    .find((m) => m.role === "assistant")
  const activity = pairToolCalls(lastAssistant?.toolCalls)

  return (
    <div
      className="flex h-[calc(100svh-5rem)] min-h-0 gap-3 md:h-[calc(100svh-6rem)]"
      onDragOver={(e) => {
        e.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragOver(false)
        if (e.dataTransfer.files?.length) chat.addFiles(e.dataTransfer.files)
      }}
    >
      {/* ── Session rail ─────────────────────────────────────────────── */}
      {showSessions ? (
        <RailCard
          title="会话"
          count={chat.sessions.length || null}
          className="w-64 shrink-0"
          action={
            <IconButton
              color="blue"
              size="sm"
              aria-label="新会话"
              onClick={() => chat.createSession()}
            >
              <Plus />
            </IconButton>
          }
        >
          {chat.sessions.length === 0 ? (
            <RailMessage>暂无会话</RailMessage>
          ) : (
            <RailBody>
              <RailList>
                {chat.sessions.map((s) => (
                  <RailRow
                    key={s.id}
                    active={chat.activeId === s.id}
                    onClick={() => chat.setActiveId(s.id)}
                    onDoubleClick={() => setRenaming(s.id)}
                    className="group"
                    title={renaming === s.id ? undefined : s.title || s.id}
                    trailing={
                      renaming === s.id ? null : (
                        <>
                          {chat.streamingIds.includes(s.id) ? (
                            <Spinner className="size-3 shrink-0" aria-label="运行中" />
                          ) : null}
                          <IconButton
                            color="gray"
                            variant="ghost"
                            size="xs"
                            aria-label="重命名"
                            className="opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                            onClick={(e) => {
                              e.stopPropagation()
                              setRenaming(s.id)
                            }}
                          >
                            <Pencil />
                          </IconButton>
                          <ConfirmDeleteButton
                            variant="ghost"
                            size="xs"
                            className="opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 data-[state=confirm]:opacity-100 data-[state=pending]:opacity-100"
                            onConfirm={() =>
                              chat.deleteSession(s.id).catch((err) => {
                                toast.error(`删除失败: ${err.message}`)
                              })
                            }
                          />
                        </>
                      )
                    }
                  >
                    {renaming === s.id ? (
                      // In-place rename: the label turns into a compact field;
                      // Enter/blur commit, Esc cancels (see InlineRename).
                      <InlineRename
                        value={s.title || ""}
                        placeholder={s.id.slice(0, 6)}
                        onCancel={() => setRenaming(null)}
                        onCommit={(title) => {
                          setRenaming(null)
                          if (!title || title === (s.title || "")) return
                          chat
                            .renameSession(s.id, title)
                            .catch((err) =>
                              toast.error(`重命名失败: ${err.message}`)
                            )
                        }}
                      />
                    ) : (
                      <span className="truncate">
                        {s.title || s.id.slice(0, 6)}
                      </span>
                    )}
                  </RailRow>
                ))}
              </RailList>
            </RailBody>
          )}
        </RailCard>
      ) : null}

      {/* ── Chat pane — the platform card (cardHover + RailHeader), body =
          scrolling message stream, footer = the composer ──────────────── */}
      <Card
        className={cn(cardHover, "relative flex min-w-0 flex-1 flex-col gap-2")}
      >
        <RailHeader
          leading={
            <IconButton
              color="gray"
              variant="ghost"
              size="sm"
              aria-label="切换会话栏"
              onClick={() => setShowSessions((v) => !v)}
            >
              {showSessions ? <PanelLeftClose /> : <PanelLeftOpen />}
            </IconButton>
          }
          icon={Bot}
          title={
            chat.sessions.find((s) => s.id === chat.activeId)?.title ||
            "AI 助手"
          }
          count={chat.streaming ? "运行中" : null}
          action={
            <span className="flex shrink-0 items-center gap-1">
              {chat.streaming ? <Spinner className="size-3.5" /> : null}
              <SessionSettings chat={chat} />
              <IconButton
                color="gray"
                variant="ghost"
                size="sm"
                aria-label="技能与知识库"
                onClick={() =>
                  onAction?.({ type: "navigate", module: "knowledge" })
                }
              >
                <BookOpen />
              </IconButton>
              <IconButton
                color="gray"
                variant="ghost"
                size="sm"
                aria-label="切换活动面板"
                className="hidden xl:inline-flex"
                onClick={() => setShowActivity((v) => !v)}
              >
                {showActivity ? <PanelRightClose /> : <PanelRightOpen />}
              </IconButton>
            </span>
          }
        />

        <ChatPane
          chat={chat}
          wide
          StreamWrap={CardContent}
          ComposerWrap={CardContent}
          onCommand={(value) => {
            if (value !== "/new") return false
            chat
              .createSession()
              .catch((err) => toast.error(`创建会话失败: ${err.message}`))
            return true
          }}
          placeholder="向 AI 助手提问… (Enter 发送,Shift+Enter 换行,可粘贴图片,/clear 清空)"
          empty={(send) => (
            <div className="flex h-full flex-col items-center justify-center gap-4">
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Sparkles />
                  </EmptyMedia>
                  <EmptyTitle>SOC AI 助手</EmptyTitle>
                  <EmptyDescription>
                    可以查询
                    DLP/天眼告警、定位身份、创建工作流、封禁域名,并直接操作左侧各模块界面。
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
              <div className="flex max-w-xl flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <Button
                    key={s}
                    size="sm"
                    variant="outline"
                    onClick={() => send(s)}
                  >
                    {s}
                  </Button>
                ))}
              </div>
            </div>
          )}
        />

        {dragOver ? (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-ai/10 text-sm font-medium">
            放下以附加文件
          </div>
        ) : null}
      </Card>

      {/* ── Activity inspector ───────────────────────────────────────── */}
      {showActivity ? (
        <RailCard
          icon={Activity}
          title="本轮活动"
          count={activity.length || null}
          className="hidden w-96 shrink-0 xl:flex"
        >
          {activity.length === 0 ? (
            <RailMessage>最近一轮回答没有调用工具。</RailMessage>
          ) : (
            // The same expandable cards as in the conversation: click a
            // row for the full input and result.
            <RailBody>
              <ol className="flex flex-col gap-1.5">
                {activity.map((c, i) => (
                  <li key={c.callId || i} className="flex min-w-0 gap-1.5">
                    <span className="w-4 shrink-0 pt-2 text-right font-mono text-[10px] text-muted-foreground">
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      {c.approval ? (
                        <ApprovalCard
                          call={c}
                          onDecide={chat.streaming ? chat.decide : undefined}
                        />
                      ) : (
                        <ToolCallCard call={c} streaming={chat.streaming} />
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </RailBody>
          )}
        </RailCard>
      ) : null}
    </div>
  )
}
