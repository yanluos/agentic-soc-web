// 会话设置 — the gear button at the top right of the assistant dialog
// (workbench chat card, floating panel, incident case session). One popover
// holds every agent setting: engine, model, thinking level, confirmation
// mode, turn cap and the user's standing instructions. They follow the USER,
// not the conversation: kept in the browser per account (agentPrefs.js) and
// sent with every turn, so a change applies from the next message.
//
// `chat` is the assistant store's view (useAgentChat) or any object with the
// same settings half (useAgentSettings, which the case session uses).
// `disabled` blocks edits.

import { useEffect, useId, useState } from "react"
import { Settings2 } from "lucide-react"

import { IconButton } from "@/components/IconButton.jsx"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils.js"

import {
  EFFORTS,
  ENGINES,
  MAX_SESSION_INSTRUCTIONS,
  MAX_SESSION_TURNS,
  defaultModelForEngine,
  modelsForEngine,
} from "./chatStore.js"

// Sentinel for the model picker's "follow the global default" row (a Radix
// Select item cannot carry an empty value).
const DEFAULT_MODEL = "__default__"

const ignore = () => {} // failures are toasted (and rolled back) by the store

export function SessionSettings({
  chat,
  className,
  size = "sm",
  disabled = false,
}) {
  const uid = useId()
  const engine = chat.sessionEngine || "pi"
  const engineModels = modelsForEngine(chat.models, engine)
  const engineDefault = defaultModelForEngine(chat.models, engine)
  const auto = chat.sessionConfirm === "auto"

  // Free-text fields are edited locally and written on blur / Enter.
  const [turns, setTurns] = useState("")
  const [instructions, setInstructions] = useState("")
  useEffect(() => {
    setTurns(chat.sessionMaxTurns > 0 ? String(chat.sessionMaxTurns) : "")
  }, [chat.sessionMaxTurns, chat.activeId])
  useEffect(() => {
    setInstructions(chat.sessionInstructions || "")
  }, [chat.sessionInstructions, chat.activeId])

  function commitTurns() {
    if (disabled) return
    chat.setSessionMaxTurns(turns).catch(ignore)
    const n = Math.floor(Number(turns))
    setTurns(
      Number.isFinite(n) && n > 0 ? String(Math.min(n, MAX_SESSION_TURNS)) : "",
    )
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <IconButton
          color={auto ? "red" : "gray"}
          variant="ghost"
          size={size}
          aria-label="会话设置"
          title={auto ? "会话设置（审批：自动允许）" : "会话设置"}
          className={className}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <Settings2 />
        </IconButton>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="max-h-[min(42rem,var(--radix-popover-content-available-height))] w-80 overflow-y-auto p-3"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* shrink-0: the popover is a flex column with a max height; the
            form must overflow (and scroll) rather than be squeezed. */}
        <FieldGroup className="shrink-0 gap-3" data-disabled={disabled}>
          <FieldDescription className="text-xs">
            设置跟随你的账号、保存在本浏览器，对你的所有对话（含安全事件案件会话）生效，从下一条消息起。
          </FieldDescription>
          <Field>
            <FieldLabel>Agent</FieldLabel>
            <ToggleGroup
              type="single"
              size="sm"
              variant="outline"
              value={engine}
              disabled={disabled}
              onValueChange={(v) =>
                v && chat.setSessionEngine(v).catch(ignore)
              }
            >
              {ENGINES.map((e) => (
                <ToggleGroupItem
                  key={e.value}
                  value={e.value}
                  title={e.hint}
                  className="px-2 text-xs"
                >
                  {e.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <FieldDescription className="text-xs">
              切换后从新上下文开始（带最近对话的文字回顾）。
            </FieldDescription>
          </Field>

          <Field>
            <FieldLabel>模型</FieldLabel>
            {engineModels.length > 0 ? (
              <Select
                value={chat.sessionModel || DEFAULT_MODEL}
                disabled={disabled}
                onValueChange={(v) =>
                  v &&
                  chat
                    .setSessionModel(v === DEFAULT_MODEL ? "" : v)
                    .catch(ignore)
                }
              >
                <SelectTrigger size="sm" aria-label="模型" className="w-full">
                  <SelectValue placeholder="模型" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={DEFAULT_MODEL}>
                    默认{engineDefault ? ` · ${engineDefault.name}` : ""}
                  </SelectItem>
                  {engineModels.map((m) => (
                    <SelectItem key={m.name} value={m.name}>
                      {m.name}
                      {m.default_model !== m.name && (
                        <span className="ml-1 font-mono text-[10px] text-muted-foreground">
                          {m.default_model}
                        </span>
                      )}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <FieldDescription className="text-xs text-destructive">
                无可用模型（需在 AI 模型中添加
                {engine === "codex" ? " OpenAI " : " Anthropic "}
                协议模型）
              </FieldDescription>
            )}
          </Field>

          <Field>
            <FieldLabel>思考强度</FieldLabel>
            <ToggleGroup
              type="single"
              size="sm"
              variant="outline"
              value={chat.sessionEffort || "medium"}
              disabled={disabled}
              onValueChange={(v) =>
                v && chat.setSessionEffort(v).catch(ignore)
              }
            >
              {EFFORTS.map((e) => (
                <ToggleGroupItem
                  key={e.value}
                  value={e.value}
                  title={e.label}
                  className="px-2.5 text-xs"
                >
                  {e.short}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Field>

          <Field>
            <FieldLabel>审批</FieldLabel>
            <ToggleGroup
              type="single"
              size="sm"
              variant="outline"
              value={auto ? "auto" : "ask"}
              disabled={disabled}
              onValueChange={(v) =>
                v && chat.setSessionConfirm(v).catch(ignore)
              }
            >
              <ToggleGroupItem value="ask" className="px-2 text-xs">
                逐次确认
              </ToggleGroupItem>
              <ToggleGroupItem
                value="auto"
                className="px-2 text-xs"
              >
                自动允许
              </ToggleGroupItem>
            </ToggleGroup>
            <FieldDescription
              className={cn("text-xs", auto && "text-destructive")}
            >
              {auto
                ? "执行命令、写文件、有副作用的工具调用不再等待确认；仍会显示并记入审计。"
                : "执行命令、写文件、有副作用的工具调用前等待你确认。"}
            </FieldDescription>
          </Field>

          <Field>
            <FieldLabel htmlFor={`${uid}-turns`}>最大轮数</FieldLabel>
            <Input
              id={`${uid}-turns`}
              disabled={disabled}
              type="number"
              inputMode="numeric"
              min={0}
              max={MAX_SESSION_TURNS}
              value={turns}
              placeholder="默认（不限）"
              onChange={(e) => setTurns(e.target.value)}
              onBlur={commitTurns}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur()
              }}
            />
            <FieldDescription className="text-xs">
              一次回答最多连续调用工具的轮数，到达后收尾作答；留空用平台默认，上限{" "}
              {MAX_SESSION_TURNS}。
            </FieldDescription>
          </Field>

          <Field>
            <FieldLabel htmlFor={`${uid}-instructions`}>补充指令</FieldLabel>
            <Textarea
              id={`${uid}-instructions`}
              disabled={disabled}
              rows={3}
              maxLength={MAX_SESSION_INSTRUCTIONS}
              value={instructions}
              placeholder="例如：回答尽量简短；结论先行；涉及封禁先给影响面评估"
              onChange={(e) => setInstructions(e.target.value)}
              onBlur={() =>
                disabled ||
                chat.setSessionInstructions(instructions).catch(ignore)
              }
              className="max-h-40 text-xs"
            />
            <FieldDescription className="text-xs">
              随你的每一轮提问附在系统提示词后（{instructions.length}/
              {MAX_SESSION_INSTRUCTIONS}）。不改变权限与审批。
            </FieldDescription>
          </Field>
        </FieldGroup>
      </PopoverContent>
    </Popover>
  )
}

// One-line summary of the active session's settings, for the composer
// footer now that the pickers live behind the gear.
export function sessionSettingsSummary(chat) {
  const engine = chat.sessionEngine || "pi"
  const model =
    chat.sessionModel ||
    defaultModelForEngine(chat.models, engine)?.name ||
    "默认模型"
  const effort =
    EFFORTS.find((e) => e.value === (chat.sessionEffort || "medium"))?.short ||
    "中"
  return [
    ENGINES.find((e) => e.value === engine)?.label || engine,
    model,
    `思考 ${effort}`,
    chat.sessionMaxTurns > 0 ? `≤${chat.sessionMaxTurns} 轮` : null,
    chat.sessionInstructions ? "有补充指令" : null,
  ]
    .filter(Boolean)
    .join(" · ")
}
