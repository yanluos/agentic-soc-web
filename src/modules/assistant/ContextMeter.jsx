// How much of the model's context window the session has used, as reported
// by the agent engine after each turn (pi and Claude Code; Codex does not
// report it). The engines compact old history on their own when it fills up,
// so "full" degrades recall rather than ending the conversation.

import { cn } from "@/lib/utils.js"

function compact(n) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}k`
  return String(n)
}

export function ContextMeter({ tokens = 0, window = 0, className }) {
  if (!(tokens > 0) || !(window > 0)) {
    return (
      <span
        className={cn("text-[11px] text-muted-foreground", className)}
        title="本会话完成一轮对话后显示上下文占用（Codex 引擎暂不提供）"
      >
        上下文 —
      </span>
    )
  }
  const pct = Math.min(100, Math.round((tokens / window) * 100))
  const left = Math.max(0, window - tokens)
  const tight = pct >= 80
  return (
    <span
      className={cn("flex items-center gap-1.5 text-[11px] text-muted-foreground", className)}
      title={`上下文已用 ${tokens.toLocaleString()} / ${window.toLocaleString()} tokens（${pct}%），剩余约 ${left.toLocaleString()}。接近上限时引擎会自动压缩较早的历史；也可以发送 /clear 或新建会话。`}
    >
      <span>上下文</span>
      <span
        role="progressbar"
        aria-label="上下文占用"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        className="h-1.5 w-16 overflow-hidden rounded-full bg-muted"
      >
        <span
          className={cn("block h-full rounded-full", tight ? "bg-destructive" : "bg-primary")}
          style={{ width: `${Math.max(pct, 2)}%` }}
        />
      </span>
      <span className={cn("tabular-nums", tight && "text-destructive")}>
        {pct}% · 剩余 {compact(left)}
      </span>
    </span>
  )
}
