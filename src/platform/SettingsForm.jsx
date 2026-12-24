// SettingsForm — the structured editor for one app_settings section. It renders
// a form from a field schema (label / help / control per key) and INFERS a
// control for every key the schema does not name, so a section never falls back
// to a raw JSON textarea. Keys it cannot render (null with no schema) are sent
// back untouched.
//
// Field schema: { key, label, help, type, placeholder, options, fields,
//   suggestions, optional, advanced, wide, min, max, step, unit,
//   keyLabel, valueLabel, keyPlaceholder, valuePlaceholder, itemLabel, addLabel }
// type: text | secret | number | bool | duration | textarea | select |
//       list | secretList | map | secretMap | object | objects
//
// Secrets follow the settings API contract: GET masks them as "__SET__"; a
// blank or masked value on PUT keeps the stored one. Inside a secret LIST the
// form sends "__SET__#<stored index>" and inside an object list each entry
// carries "__from": <stored index>, so deleting an entry never shifts the
// others onto the wrong stored secret (soc-server settings.mergeSecret*).
import { useMemo, useRef, useState } from "react"
import { Plus, Trash2, X } from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"

import { ConfiguredBadge, SaveButton, SubSection, useSection } from "./settingsUi.jsx"

const MASK = "__SET__"
const FROM = "__from" // stored index of an object-list entry (stripped by the server)
const UID = "__uid" // client-only React key of an object-list entry
// mirrors soc-server settings.secretKey
const SECRET_RE = /(secret|password|token|_keys?$|apikey)/i
const DURATION_RE = /^(\d+(\.\d+)?(ns|us|µs|ms|s|m|h))+$/

let uidSeq = 0
const nextUid = () => `e${++uidSeq}`

const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v)

// formatDuration renders Go nanoseconds the way time.Duration prints them
// ("30s", "20m", "1h30m").
export function formatDuration(ns) {
  if (typeof ns !== "number" || !Number.isFinite(ns)) return String(ns ?? "")
  if (ns === 0) return "0s"
  if (ns % 1e6 !== 0) return `${ns}ns`
  let ms = ns / 1e6
  const h = Math.floor(ms / 3.6e6)
  ms -= h * 3.6e6
  const m = Math.floor(ms / 6e4)
  ms -= m * 6e4
  const s = ms / 1000
  return `${h ? `${h}h` : ""}${m ? `${m}m` : ""}${s ? `${s}s` : ""}`
}

function inferType(key, value, isSecret) {
  if (typeof value === "boolean") return "bool"
  if (typeof value === "number") return "number"
  if (typeof value === "string") {
    if (value === MASK || isSecret(key)) return "secret"
    return value.includes("\n") ? "textarea" : "text"
  }
  if (Array.isArray(value)) {
    if (value.some(isPlainObject)) return "objects"
    return isSecret(key) ? "secretList" : "list"
  }
  if (isPlainObject(value)) {
    const vals = Object.values(value)
    if (vals.every((v) => typeof v === "string")) {
      // {} is ambiguous; a string→string map is the only editable reading
      return isSecret(key) ? "secretMap" : "map"
    }
    return "object"
  }
  return null // null / unknown: left untouched
}

// resolveFields completes a schema against the loaded data: schema fields keep
// their order, every other key present in the data gets an inferred control.
export function resolveFields(schema, data, secretKeys = []) {
  const declared = new Set(secretKeys)
  const isSecret = (k) => declared.has(k) || SECRET_RE.test(k)
  const walk = (fields, value) => {
    const obj = isPlainObject(value) ? value : {}
    const out = []
    const seen = new Set()
    for (const f of fields || []) {
      seen.add(f.key)
      const type = f.type || inferType(f.key, obj[f.key], isSecret) || "text"
      out.push(complete({ ...f, type }, obj[f.key]))
    }
    for (const key of Object.keys(obj).sort()) {
      if (seen.has(key) || key === FROM || key === UID) continue
      const type = inferType(key, obj[key], isSecret)
      if (type) out.push(complete({ key, type, label: key, inferred: true }, obj[key]))
    }
    return out
  }
  const complete = (f, value) => {
    if (f.type === "object") return { ...f, fields: walk(f.fields, value) }
    if (f.type === "objects") {
      // union of the keys over all entries, so no entry's field goes missing
      const merged = {}
      for (const item of Array.isArray(value) ? value : []) {
        if (!isPlainObject(item)) continue
        for (const [k, v] of Object.entries(item)) if (merged[k] == null) merged[k] = v
      }
      return { ...f, fields: walk(f.fields, merged) }
    }
    return f
  }
  return walk(schema, data)
}

// toForm turns the loaded (masked) section into form state.
function toForm(fields, data) {
  const out = { ...(isPlainObject(data) ? data : {}) }
  for (const f of fields) {
    const v = out[f.key]
    switch (f.type) {
      case "duration":
        out[f.key] = typeof v === "number" ? formatDuration(v) : (v ?? "")
        break
      case "number":
        out[f.key] = v == null ? "" : v
        break
      case "bool":
        out[f.key] = !!v
        break
      case "list":
        out[f.key] = Array.isArray(v) ? v.map(String) : []
        break
      case "secretList":
        out[f.key] = (Array.isArray(v) ? v : []).map((e, i) => (e === MASK ? `${MASK}#${i}` : String(e ?? "")))
        break
      case "map":
      case "secretMap":
        out[f.key] = isPlainObject(v) ? v : {}
        break
      case "object":
        out[f.key] = toForm(f.fields, v)
        break
      case "objects":
        out[f.key] = (Array.isArray(v) ? v : [])
          .filter(isPlainObject)
          .map((item, i) => ({ ...toForm(f.fields, item), [FROM]: i, [UID]: nextUid() }))
        break
      default:
        out[f.key] = v ?? ""
    }
  }
  return out
}

// fromForm validates and serializes form state back into the section JSON.
function fromForm(fields, form, errors, path = "") {
  const out = { ...form }
  delete out[UID]
  for (const f of fields) {
    const v = form[f.key]
    const name = `${path}${f.label || f.key}`
    switch (f.type) {
      case "number": {
        if (v === "" || v == null) {
          if (f.optional) delete out[f.key]
          else out[f.key] = 0
          break
        }
        const n = Number(v)
        if (!Number.isFinite(n)) errors.push(`${name}：不是数字`)
        else if (f.min != null && n < f.min) errors.push(`${name}：不能小于 ${f.min}`)
        else if (f.max != null && n > f.max) errors.push(`${name}：不能大于 ${f.max}`)
        out[f.key] = n
        break
      }
      case "duration": {
        const s = String(v ?? "").trim()
        if (s === "" && f.optional) {
          delete out[f.key]
          break
        }
        if (!DURATION_RE.test(s)) errors.push(`${name}：时长格式应为 30s / 5m / 1h30m`)
        out[f.key] = s
        break
      }
      case "text":
      case "select":
        out[f.key] = String(v ?? "").trim()
        break
      case "secret":
        out[f.key] = String(v ?? "").trim()
        break
      case "list":
        out[f.key] = (v || []).map((e) => String(e).trim()).filter(Boolean)
        break
      case "secretList":
        out[f.key] = (v || []).map((e) => String(e).trim()).filter(Boolean)
        break
      case "object":
        out[f.key] = fromForm(f.fields, v || {}, errors, `${name} › `)
        break
      case "objects":
        out[f.key] = (v || []).map((item, i) => {
          const o = fromForm(f.fields, item, errors, `${name} #${i + 1} › `)
          if (o[FROM] == null) delete o[FROM]
          return o
        })
        break
      default:
        break
    }
  }
  return out
}

// ── controls ────────────────────────────────────────────────────────────────

function SecretInput({ id, value, onChange, placeholder }) {
  // had: the section holds a value for this secret (remembered across typing)
  const [had] = useState(value === MASK)
  return (
    <Input
      id={id}
      type="password"
      autoComplete="new-password"
      value={value === MASK ? "" : value || ""}
      onChange={(e) => onChange(e.target.value || (had ? MASK : ""))}
      placeholder={had ? "已配置，留空不修改" : placeholder || "未配置"}
    />
  )
}

// TagInput — a list of short strings as removable chips. Enter / comma / a
// pasted multi-line block adds entries.
function TagInput({ id, value, onChange, placeholder, suggestions }) {
  const [draft, setDraft] = useState("")
  const list = value || []
  const add = (raw) => {
    const parts = String(raw)
      .split(/[\n,，;；]+/)
      .map((s) => s.trim())
      .filter(Boolean)
    if (!parts.length) return
    const next = [...list]
    for (const p of parts) if (!next.includes(p)) next.push(p)
    onChange(next)
    setDraft("")
  }
  const rest = (suggestions || []).filter((s) => !list.includes(s.value ?? s))
  return (
    <div className="flex flex-col gap-2">
      {list.length ? (
        <div className="flex flex-wrap gap-1.5">
          {list.map((item, i) => (
            <Badge key={`${item}-${i}`} variant="secondary" className="gap-1 pr-1 font-mono text-xs font-normal">
              <span className="max-w-80 truncate">{item}</span>
              <button
                type="button"
                className="rounded-sm text-muted-foreground hover:text-foreground"
                aria-label={`移除 ${item}`}
                onClick={() => onChange(list.filter((_, j) => j !== i))}
              >
                <X className="size-3" />
              </button>
            </Badge>
          ))}
        </div>
      ) : null}
      <div className="flex gap-2">
        <Input
          id={id}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault()
              add(draft)
            }
          }}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text")
            if (/[\n,，;；]/.test(text)) {
              e.preventDefault()
              add(text)
            }
          }}
          onBlur={() => add(draft)}
          placeholder={placeholder || (list.length ? "继续添加，回车确认" : "输入后回车添加，可粘贴多行")}
          autoComplete="off"
        />
        <Button type="button" variant="outline" size="sm" className="h-9 shrink-0" onClick={() => add(draft)} disabled={!draft.trim()}>
          <Plus data-icon="inline-start" />
          添加
        </Button>
      </div>
      {rest.length ? (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          可选：
          {rest.map((s) => {
            const val = s.value ?? s
            return (
              <button key={val} type="button" onClick={() => add(val)}>
                <Badge variant="outline" className="cursor-pointer font-normal hover:bg-muted">
                  + {s.label ? `${s.label}（${val}）` : val}
                </Badge>
              </button>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

// SecretList — stored entries show as locked rows (their value never leaves the
// server); new ones are typed in.
function SecretList({ id, value, onChange, itemLabel = "密钥", addLabel }) {
  const list = value || []
  const set = (i, v) => onChange(list.map((e, j) => (j === i ? v : e)))
  return (
    <div className="flex flex-col gap-2">
      {list.map((item, i) => {
        const stored = item.startsWith(`${MASK}#`)
        return (
          <div key={i} className="flex items-center gap-2">
            <span className="w-6 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{i + 1}</span>
            {stored ? (
              <Input disabled value="" placeholder={`已配置的${itemLabel}（不回显）`} />
            ) : (
              <Input
                id={i === list.length - 1 ? id : undefined}
                type="password"
                autoComplete="new-password"
                value={item}
                onChange={(e) => set(i, e.target.value)}
                placeholder={`新${itemLabel}`}
              />
            )}
            {stored ? <ConfiguredBadge ok /> : null}
            <RemoveButton onClick={() => onChange(list.filter((_, j) => j !== i))} />
          </div>
        )
      })}
      <AddButton onClick={() => onChange([...list, ""])}>{addLabel || `添加${itemLabel}`}</AddButton>
    </div>
  )
}

function RemoveButton({ onClick, label = "删除" }) {
  return (
    <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0 text-muted-foreground hover:text-destructive" onClick={onClick} aria-label={label} title={label}>
      <Trash2 className="size-4" />
    </Button>
  )
}

function AddButton({ onClick, children }) {
  return (
    <Button type="button" variant="outline" size="sm" className="self-start" onClick={onClick}>
      <Plus data-icon="inline-start" />
      {children}
    </Button>
  )
}

// KeyValueRows — a {name: value} map as rows. Rows live in local state (so a
// half-typed or duplicate name does not vanish) and emit the object on change.
// secret: stored rows keep their name fixed (the server merges by name) and
// their value write-only.
function KeyValueRows({ value, onChange, secret, field }) {
  const [rows, setRows] = useState(() =>
    Object.entries(value || {}).map(([k, v]) => ({ id: nextUid(), k, v: secret && v === MASK ? "" : String(v ?? ""), stored: secret && v === MASK })),
  )
  const emit = (next) => {
    setRows(next)
    const obj = {}
    for (const r of next) {
      const k = r.k.trim()
      if (!k) continue
      obj[k] = secret ? r.v.trim() || (r.stored ? MASK : "") : r.v
    }
    onChange(obj)
  }
  const patch = (id, p) => emit(rows.map((r) => (r.id === id ? { ...r, ...p } : r)))
  const { keyLabel = "名称", valueLabel = "值", keyPlaceholder, valuePlaceholder, addLabel = "添加一行" } = field
  return (
    <div className="flex flex-col gap-2">
      {rows.length ? (
        <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] items-center gap-x-2 gap-y-2">
          <span className="text-xs text-muted-foreground">{keyLabel}</span>
          <span className="text-xs text-muted-foreground">{valueLabel}</span>
          <span />
          {rows.map((r) => (
            <KeyValueRow key={r.id} row={r} secret={secret} patch={patch} keyPlaceholder={keyPlaceholder} valuePlaceholder={valuePlaceholder} onRemove={() => emit(rows.filter((x) => x.id !== r.id))} />
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">暂无条目。</p>
      )}
      <AddButton onClick={() => emit([...rows, { id: nextUid(), k: "", v: "", stored: false }])}>{addLabel}</AddButton>
    </div>
  )
}

function KeyValueRow({ row, secret, patch, keyPlaceholder, valuePlaceholder, onRemove }) {
  return (
    <>
      <Input value={row.k} disabled={row.stored} onChange={(e) => patch(row.id, { k: e.target.value })} placeholder={keyPlaceholder} autoComplete="off" />
      <Input
        type={secret ? "password" : "text"}
        autoComplete={secret ? "new-password" : "off"}
        value={row.v}
        onChange={(e) => patch(row.id, { v: e.target.value })}
        placeholder={row.stored ? "已配置，留空不修改" : valuePlaceholder}
      />
      <RemoveButton onClick={onRemove} />
    </>
  )
}

// ObjectList — a list of entries (e.g. 飞连租户), each a bordered sub-form.
function ObjectList({ field, value, onChange, idPrefix }) {
  const list = value || []
  const { itemLabel = "条目", addLabel } = field
  const blank = () => ({ ...toForm(field.fields, {}), [UID]: nextUid() })
  return (
    <div className="flex flex-col gap-3">
      {list.map((item, i) => {
        const title = field.itemTitle ? item[field.itemTitle] : item.name
        return (
          <div key={item[UID]} className="rounded-lg border">
            <div className="flex items-center gap-2 border-b bg-muted/30 px-3 py-1.5">
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{title || `${itemLabel} ${i + 1}`}</span>
              {item[FROM] == null ? (
                <Badge variant="outline" className="text-[11px] font-normal">
                  新增
                </Badge>
              ) : null}
              <RemoveButton label={`删除${itemLabel}`} onClick={() => onChange(list.filter((_, j) => j !== i))} />
            </div>
            <div className="px-3 py-3">
              <Fields fields={field.fields} value={item} onChange={(next) => onChange(list.map((e, j) => (j === i ? next : e)))} idPrefix={`${idPrefix}-${item[UID]}`} />
            </div>
          </div>
        )
      })}
      {!list.length ? <p className="text-xs text-muted-foreground">暂无{itemLabel}。</p> : null}
      <AddButton onClick={() => onChange([...list, blank()])}>{addLabel || `添加${itemLabel}`}</AddButton>
    </div>
  )
}

// full-width control types (everything else shares a two-column grid)
const WIDE = new Set(["textarea", "list", "secretList", "map", "secretMap", "object", "objects"])

function Control({ field: f, value, onChange, id }) {
  switch (f.type) {
    case "secret":
      return <SecretInput id={id} value={value} onChange={onChange} placeholder={f.placeholder} />
    case "number":
      return (
        <div className="flex items-center gap-2">
          <Input id={id} type="number" inputMode="decimal" min={f.min} max={f.max} step={f.step} value={value ?? ""} onChange={(e) => onChange(e.target.value)} placeholder={f.placeholder} />
          {f.unit ? <span className="shrink-0 text-sm text-muted-foreground">{f.unit}</span> : null}
        </div>
      )
    case "duration":
      return <Input id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value)} placeholder={f.placeholder || "如 30s / 5m / 1h"} autoComplete="off" className="font-mono" />
    case "textarea":
      return <Textarea id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value)} placeholder={f.placeholder} spellCheck={false} className={cn("max-h-56 min-h-24 overflow-y-auto text-xs", f.mono !== false && "font-mono")} />
    case "select": {
      // Radix 的 SelectItem 不接受空字符串 value（会抛错并拖垮整页），空值选项直接忽略。
      const opts = (f.options || []).filter((o) => (o.value ?? o) !== "")
      const known = opts.some((o) => (o.value ?? o) === value)
      return (
        <Select value={value || undefined} onValueChange={onChange}>
          <SelectTrigger id={id} className="w-full">
            <SelectValue placeholder={f.placeholder || "请选择"} />
          </SelectTrigger>
          <SelectContent>
            {!known && value ? <SelectItem value={value}>{value}（当前值）</SelectItem> : null}
            {opts.map((o) => {
              const val = o.value ?? o
              return (
                <SelectItem key={val} value={val}>
                  {o.label || val}
                </SelectItem>
              )
            })}
          </SelectContent>
        </Select>
      )
    }
    case "list":
      return <TagInput id={id} value={value} onChange={onChange} placeholder={f.placeholder} suggestions={f.suggestions} />
    case "secretList":
      return <SecretList id={id} value={value} onChange={onChange} itemLabel={f.itemLabel} addLabel={f.addLabel} />
    case "map":
      return <KeyValueRows value={value} onChange={onChange} field={f} />
    case "secretMap":
      return <KeyValueRows value={value} onChange={onChange} field={f} secret />
    case "objects":
      return <ObjectList field={f} value={value} onChange={onChange} idPrefix={id} />
    default:
      return <Input id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value)} placeholder={f.placeholder} autoComplete="off" />
  }
}

function FieldRow({ field: f, value, onChange, idPrefix }) {
  const id = `${idPrefix}-${f.key}`
  const wide = f.wide ?? WIDE.has(f.type)
  const label = (
    <>
      {f.label || f.key}
      {f.label && f.label !== f.key ? <code className="text-[11px] font-normal text-muted-foreground">{f.key}</code> : null}
    </>
  )
  if (f.type === "bool") {
    return (
      <Field orientation="horizontal" className={cn("rounded-lg border px-3 py-2.5", wide && "md:col-span-2")}>
        <FieldContent>
          <FieldLabel htmlFor={id} className="items-baseline">
            {label}
          </FieldLabel>
          {f.help ? <FieldDescription className="text-xs">{f.help}</FieldDescription> : null}
        </FieldContent>
        <Switch id={id} checked={!!value} onCheckedChange={(v) => onChange(!!v)} />
      </Field>
    )
  }
  if (f.type === "object") {
    return (
      <div className="md:col-span-2">
        <SubSection title={f.label || f.key} defaultOpen={f.defaultOpen}>
          {f.help ? <p className="text-xs text-muted-foreground">{f.help}</p> : null}
          <Fields fields={f.fields} value={value || {}} onChange={onChange} idPrefix={id} />
        </SubSection>
      </div>
    )
  }
  return (
    <Field className={cn(wide && "md:col-span-2")}>
      <FieldLabel htmlFor={id} className="items-baseline">
        {label}
      </FieldLabel>
      <Control field={f} value={value} onChange={onChange} id={id} />
      {f.help ? <FieldDescription className="text-xs">{f.help}</FieldDescription> : null}
    </Field>
  )
}

function Fields({ fields, value, onChange, idPrefix }) {
  const main = fields.filter((f) => !f.advanced)
  const advanced = fields.filter((f) => f.advanced)
  const row = (f) => <FieldRow key={f.key} field={f} value={value?.[f.key]} onChange={(v) => onChange({ ...value, [f.key]: v })} idPrefix={idPrefix} />
  return (
    <div className="flex flex-col gap-4">
      {main.length ? <div className="grid grid-cols-1 items-start gap-x-4 gap-y-4 md:grid-cols-2">{main.map(row)}</div> : null}
      {advanced.length ? (
        <SubSection title={`高级选项（${advanced.length}）`}>
          <div className="grid grid-cols-1 items-start gap-x-4 gap-y-4 md:grid-cols-2">{advanced.map(row)}</div>
        </SubSection>
      ) : null}
    </div>
  )
}

// SettingsForm renders `data` (a loaded, masked section) and calls
// onSubmit(sectionJSON) with the validated result.
export function SettingsForm({ data, fields: schema, secretKeys, onSubmit, saving, idPrefix = "cfg" }) {
  const fields = useMemo(() => resolveFields(schema, data, secretKeys), [schema, data, secretKeys])
  const [form, setForm] = useState(() => toForm(fields, data))
  const dirty = useRef(false)

  function submit(e) {
    e?.preventDefault()
    const errors = []
    const out = fromForm(fields, form, errors)
    if (errors.length) {
      toast.error(errors[0], errors.length > 1 ? { description: `另有 ${errors.length - 1} 处需要修正` } : undefined)
      return
    }
    onSubmit(out)
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      {fields.length ? (
        <FieldGroup>
          <Fields
            fields={fields}
            value={form}
            onChange={(next) => {
              dirty.current = true
              setForm(next)
            }}
            idPrefix={idPrefix}
          />
        </FieldGroup>
      ) : (
        <p className="text-sm text-muted-foreground">该分区暂无可配置项。</p>
      )}
      {fields.length ? <SaveButton onClick={submit} saving={saving} /> : null}
    </form>
  )
}

// SectionFormEditor — loads one app_settings section and edits it as a form.
// `fields` is the optional schema (plugins pass theirs through
// settingsSections[].fields); without it every control is inferred.
export function SectionFormEditor({ sectionKey, apiClient, setError, title, fields, secretKeys }) {
  const { data, loading, saving, save } = useSection(apiClient, sectionKey, setError)
  // remount the form on every (re)load so it starts from the stored values
  const version = useRef(0)
  const seen = useRef(null)
  if (data !== seen.current) {
    seen.current = data
    version.current += 1
  }
  if (loading && data === null) return <Skeleton className="h-32 w-full" />
  return (
    <SettingsForm
      key={version.current}
      data={data || {}}
      fields={fields}
      secretKeys={secretKeys}
      saving={saving || loading}
      onSubmit={(next) => save(next, title)}
      idPrefix={`cfg-${sectionKey}`}
    />
  )
}

// Kept for plugins built against the earlier SDK name.
export const SectionJsonEditor = SectionFormEditor
