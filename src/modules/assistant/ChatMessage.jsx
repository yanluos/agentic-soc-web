// Shared chat message renderer, used by both the full-page AssistantModule
// and the FloatingAi panel so the two surfaces stay visually consistent.
// Assistant messages interleave: thinking (collapsed) → tool cards → markdown.

import { CircleSlash, Pencil } from "lucide-react"
import { Button } from "@/components/ui/button"
import { MarkdownText } from "@/components/MarkdownText.jsx"
import { cardStatic } from "@/lib/styles"
import { cn } from "@/lib/utils.js"
import { Attachment } from "./Attachment.jsx"
import { ThinkingBlock } from "./ThinkingBlock.jsx"
import { ApprovalCard, ToolCallCard, pairToolCalls } from "./ToolCallCard.jsx"

// The turn did not finish: stopped by the user, or failed before answering.
function InterruptedNote() {
  return (
    <div className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
      <CircleSlash className="size-3" />
      本轮已中断，回答未完成
    </div>
  )
}

// onDecide(callId, approve): answers a pending confirmation card; omit it in
// read-only views. onRetry: present on the user message of an interrupted
// last turn — puts that prompt back in the composer to edit and re-submit.
export function ChatMessage({ msg, streaming = false, wide = false, onDecide, onRetry }) {
  if (msg.role === "user") {
    const attachments = msg.attachments || []
    return (
      <li className="flex flex-col items-end gap-1">
        <div
          className={cn(
            "rounded-lg bg-ai px-3 py-2 text-sm text-ai-foreground whitespace-pre-wrap",
            wide ? "max-w-[70%]" : "max-w-[85%]",
            cardStatic,
          )}
        >
          {msg.text ?? msg.content}
        </div>
        {attachments.length ? (
          <div className="flex max-w-[85%] flex-wrap justify-end gap-1">
            {attachments.map((p, i) => (
              <Attachment key={i} path={p} />
            ))}
          </div>
        ) : null}
        {onRetry ? (
          <Button size="sm" variant="ghost" onClick={onRetry}>
            <Pencil data-icon="inline-start" />
            编辑并重新提交
          </Button>
        ) : null}
      </li>
    )
  }

  const text = msg.text ?? msg.content
  const toolCalls = pairToolCalls(msg.toolCalls ?? msg.tools)

  // History artifacts (aborted turns) can be fully empty — render nothing
  // instead of a stray "…" bubble.
  if (!streaming && !text && !msg.thinking && toolCalls.length === 0) {
    return msg.interrupted ? (
      <li className="flex flex-col items-start">
        <InterruptedNote />
      </li>
    ) : null
  }

  return (
    <li className="flex flex-col items-start gap-1">
      <div
        className={cn(
          "max-w-[85%] rounded-lg bg-card px-3 py-2 text-sm",
          cardStatic,
        )}
      >
        <ThinkingBlock text={msg.thinking} streaming={streaming && !text && toolCalls.length === 0} />
        {toolCalls.length ? (
          <div className="mb-1.5 flex flex-col gap-1">
            {toolCalls.map((c, i) =>
              c.approval ? (
                <ApprovalCard key={c.callId || i} call={c} onDecide={streaming ? onDecide : undefined} />
              ) : (
                <ToolCallCard key={i} call={c} streaming={streaming} />
              ),
            )}
          </div>
        ) : null}
        {text ? (
          <MarkdownText>{text}</MarkdownText>
        ) : !streaming && !msg.interrupted ? (
          <span className="text-muted-foreground">…</span>
        ) : null}
        {msg.interrupted && !streaming ? <InterruptedNote /> : null}
        {streaming && !text && toolCalls.length === 0 && !msg.thinking ? (
          <span className="text-sm text-muted-foreground">…</span>
        ) : null}
      </div>
    </li>
  )
}
