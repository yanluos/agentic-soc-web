// ChatPane — the assistant conversation front end: the scrolling message
// stream and the composer (retry banner, attachments, input, send/stop, the
// one-line settings summary and the context meter).
//
// It is the ONE chat UI of the platform. The workbench (AssistantModule)
// renders it over the personal-session store (useAgentChat); plugins get it
// from the platform SDK as `AssistantChatPane` (see src/platform/index.js)
// and point it at their own conversation by passing a `chat` object of the
// same shape — the incident case session (plugins/secincident/CaseChat.jsx)
// does exactly that. Nothing here knows which backend route is behind `chat`.
//
// `chat` contract (what this component reads):
//   messages[], streaming, attachments[{name,path}], uploading?
//   sendMessage(text), stop(), decide(callId, approve)
//   addFiles(files), addPastedFiles(files), removeAttachment(index)
//   retrying?, interruptedTurn?, beginRetry?(), cancelRetry?()   (optional flow)
//   contextTokens?, contextWindow?
//   session* settings (see SessionSettings.jsx) for the summary line
// The settings gear itself (SessionSettings) is placed by the host, at the
// top right of whatever frames this pane.

import { useEffect, useRef, useState } from "react"
import { Paperclip, Pencil, Send, Square } from "lucide-react"

import { Button } from "@/components/ui/button"
import { IconButton } from "@/components/IconButton.jsx"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Spinner } from "@/components/ui/spinner"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { cn } from "@/lib/utils.js"

import { ChatMessage } from "./ChatMessage.jsx"
import { Attachment, pastedFiles } from "./Attachment.jsx"
import { ContextMeter } from "./ContextMeter.jsx"
import { sessionSettingsSummary } from "./SessionSettings.jsx"

export function ChatPane({
  chat,
  // Layout: the two blocks are siblings so a host Card can pass CardContent.
  StreamWrap = "div",
  ComposerWrap = "div",
  streamClassName,
  composerClassName,
  wide = false, // wide bubbles (full-page workbench)
  loading = false, // first load of the transcript
  // empty(send) → what the stream shows with no messages.
  empty,
  // afterMessages(send) → extra <li> items under the last message.
  afterMessages,
  // A line above the composer (e.g. "someone else's turn is running").
  notice,
  // onCommand(text) → true when the host consumed the text (slash commands).
  onCommand,
  // Extra controls at the composer's right end, before send/stop.
  actions,
  // The session is shared (case session): the summary never shows 自动允许.
  shared = false,
  placeholder = "向 AI 助手提问… (Enter 发送,Shift+Enter 换行,可粘贴图片)",
  streamingPlaceholder = "AI 正在回答，可以先写下一条（回答结束或停止后发送）…",
  hint = "可粘贴或拖入图片、文件",
}) {
  const [input, setInput] = useState("")
  const inputRef = useRef(null)
  const messages = chat.messages || []
  const attachments = chat.attachments || []

  // Smart stick-to-bottom: only auto-scroll when the user is already near
  // the bottom, so reading history isn't yanked away by streaming updates.
  const scrollRef = useRef(null)
  const nearBottomRef = useRef(true)
  useEffect(() => {
    const el = scrollRef.current
    if (el && nearBottomRef.current) el.scrollTop = el.scrollHeight
  }, [messages])

  function onScroll() {
    const el = scrollRef.current
    if (!el) return
    nearBottomRef.current =
      el.scrollHeight - el.scrollTop - el.clientHeight < 80
  }

  function send(text) {
    const value = String(text ?? input).trim()
    if (!value && attachments.length === 0) return
    // A turn is running: keep what was typed for when it ends.
    if (chat.streaming) return
    if (onCommand?.(value)) {
      setInput("")
      return
    }
    nearBottomRef.current = true
    chat.sendMessage(value)
    setInput("")
  }

  // Edit-and-resubmit of the interrupted last turn.
  function startRetry() {
    const text = chat.beginRetry?.()
    if (text == null) return
    setInput(text)
    requestAnimationFrame(() => inputRef.current?.focus())
  }

  function cancelRetry() {
    chat.cancelRetry?.()
    setInput("")
  }

  function pickFiles() {
    const el = document.createElement("input")
    el.type = "file"
    el.multiple = true
    el.onchange = () => el.files && chat.addFiles(el.files)
    el.click()
  }

  const auto = !shared && chat.sessionConfirm === "auto"

  return (
    <>
      <StreamWrap
        ref={scrollRef}
        onScroll={onScroll}
        className={cn(
          "min-h-0 thin-scrollbar flex-1 overflow-y-auto",
          streamClassName,
        )}
      >
        {loading && messages.length === 0 ? (
          <div className="flex justify-center p-6">
            <Spinner />
          </div>
        ) : messages.length === 0 ? (
          (empty?.(send) ?? null)
        ) : (
          <ul className="flex flex-col gap-3">
            {messages.map((m, i) => {
              const bubble = (
                <ChatMessage
                  key={m.id || i}
                  msg={m}
                  wide={wide}
                  streaming={chat.streaming && i === messages.length - 1}
                  onDecide={chat.decide}
                  onRetry={
                    chat.interruptedTurn?.user === m && !chat.retrying
                      ? startRetry
                      : undefined
                  }
                />
              )
              // Shared conversations label each question with its speaker.
              return m.role === "user" && m.author ? (
                <li key={m.id || i} className="flex flex-col items-end gap-1">
                  <span className="text-[11px] text-muted-foreground">
                    {m.author}
                  </span>
                  <ul className="w-full">{bubble}</ul>
                </li>
              ) : (
                bubble
              )
            })}
            {afterMessages?.(send)}
          </ul>
        )}
      </StreamWrap>

      {/* composer: the input group holds only what belongs to the message
          being written (text, attach, send/stop). */}
      <ComposerWrap className={cn("flex flex-col gap-2", composerClassName)}>
        {notice}

        {chat.retrying ? (
          <Alert>
            <Pencil />
            <AlertDescription className="flex items-center gap-2">
              <span className="min-w-0 flex-1">
                正在修改被中断的提问：发送后替换那一轮，它的输出会从会话记录和模型上下文中清除。
              </span>
              <Button size="sm" variant="outline" onClick={cancelRetry}>
                取消
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}

        {attachments.length > 0 ? (
          <div className="flex flex-wrap items-end gap-2">
            {attachments.map((a, i) => (
              <Attachment
                key={a.path || i}
                path={a.path}
                name={a.name}
                size="sm"
                onRemove={() => chat.removeAttachment(i)}
              />
            ))}
          </div>
        ) : null}

        <InputGroup>
          <InputGroupTextarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onPaste={(e) => {
              const files = pastedFiles(e)
              if (!files) return // plain text: default paste
              e.preventDefault()
              chat.addPastedFiles(files)
            }}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault()
                send()
              }
            }}
            placeholder={chat.streaming ? streamingPlaceholder : placeholder}
            rows={1}
            className="max-h-40 min-h-9"
          />
          <InputGroupAddon align="block-end">
            <InputGroupButton
              size="icon-xs"
              aria-label="附加文件"
              onClick={pickFiles}
              disabled={!!chat.uploading}
            >
              {chat.uploading ? <Spinner /> : <Paperclip />}
            </InputGroupButton>
            <span className="min-w-0 truncate text-[11px] text-muted-foreground">
              {hint}
            </span>
            <span className="ml-auto flex items-center gap-1">
              {actions}
              {chat.streaming ? (
                <IconButton
                  color="red"
                  variant="solid"
                  size="xs"
                  aria-label="停止"
                  onClick={chat.stop}
                >
                  <Square />
                </IconButton>
              ) : (
                <IconButton
                  color="ai"
                  variant="solid"
                  size="xs"
                  aria-label={chat.retrying ? "重新提交" : "发送"}
                  onClick={() => send()}
                  disabled={!input.trim() && attachments.length === 0}
                >
                  <Send />
                </IconButton>
              )}
            </span>
          </InputGroupAddon>
        </InputGroup>

        {/* Settings live behind the gear the host places at the top right;
            this row only says what is in effect (and how full the context
            is). */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="min-w-0 truncate text-[11px] text-muted-foreground">
            {sessionSettingsSummary(chat)}
          </span>
          {auto ? (
            <span className="text-[11px] text-destructive">审批：自动允许</span>
          ) : null}
          <ContextMeter
            tokens={chat.contextTokens}
            window={chat.contextWindow}
            className="ml-auto"
          />
        </div>
      </ComposerWrap>
    </>
  )
}
