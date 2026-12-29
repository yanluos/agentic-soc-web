// The user's agent settings: engine, model, thinking level, confirmation
// mode, turn cap and standing instructions. They follow the USER, not a
// session — the same values apply to every conversation that user has
// (personal sessions and incident case sessions alike) — and they live in
// this browser, keyed by account:
//   cookie        soc_agent_prefs_<uid>         everything but the instructions
//   localStorage  soc_agent_instructions_<uid>  the instructions (up to 2000
//                 characters — more than a 4 KB cookie holds once encoded)
// Every chat request carries them as `settings` (turnSettings in soc-ai);
// the server applies them to that turn only.

import { useSyncExternalStore } from "react"
import { decodeToken, getStoredToken } from "@/lib/jwt.js"

export const MAX_SESSION_TURNS = 200
export const MAX_SESSION_INSTRUCTIONS = 2000

const DEFAULTS = Object.freeze({
  engine: "pi",
  model: "",
  effort: "medium",
  confirm: "ask",
  maxTurns: 0,
  instructions: "",
})
const ENGINES = ["pi", "claude-code", "codex"]
const EFFORT_VALUES = ["low", "medium", "high", "max"]
const YEAR = 365 * 24 * 3600

function account() {
  const c = decodeToken(getStoredToken())
  return String(c?.uid ?? c?.username ?? "anon")
}

function readCookie(name) {
  const hit = document.cookie.split("; ").find((p) => p.startsWith(name + "="))
  if (!hit) return null
  try {
    return JSON.parse(decodeURIComponent(hit.slice(name.length + 1)))
  } catch {
    return null
  }
}

function clean(p) {
  const turns = Math.floor(Number(p?.maxTurns))
  return {
    engine: ENGINES.includes(p?.engine) ? p.engine : DEFAULTS.engine,
    model: typeof p?.model === "string" ? p.model : "",
    effort: EFFORT_VALUES.includes(p?.effort) ? p.effort : DEFAULTS.effort,
    confirm: p?.confirm === "auto" ? "auto" : "ask",
    maxTurns: Number.isFinite(turns) && turns > 0 ? Math.min(turns, MAX_SESSION_TURNS) : 0,
    instructions: typeof p?.instructions === "string" ? p.instructions.slice(0, MAX_SESSION_INSTRUCTIONS) : "",
  }
}

let cachedFor = null
let cached = DEFAULTS
const listeners = new Set()

function load(who) {
  let instructions = ""
  try {
    instructions = localStorage.getItem(`soc_agent_instructions_${who}`) || ""
  } catch {
    /* storage unavailable */
  }
  return clean({ ...readCookie(`soc_agent_prefs_${who}`), instructions })
}

// The current account's settings (a stable object until they change).
export function getAgentPrefs() {
  const who = account()
  if (who !== cachedFor) {
    cachedFor = who
    cached = load(who)
  }
  return cached
}

export function setAgentPrefs(patch) {
  const who = account()
  const next = clean({ ...getAgentPrefs(), ...patch })
  cachedFor = who
  cached = next
  const { instructions, ...small } = next
  document.cookie = `soc_agent_prefs_${who}=${encodeURIComponent(JSON.stringify(small))}; path=/; max-age=${YEAR}; SameSite=Lax`
  try {
    if (instructions) localStorage.setItem(`soc_agent_instructions_${who}`, instructions)
    else localStorage.removeItem(`soc_agent_instructions_${who}`)
  } catch {
    /* best-effort */
  }
  listeners.forEach((fn) => fn())
  return next
}

export function subscribeAgentPrefs(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function useAgentPrefs() {
  return useSyncExternalStore(subscribeAgentPrefs, getAgentPrefs, getAgentPrefs)
}

// The `settings` field of a chat request body.
export function agentTurnSettings() {
  const p = getAgentPrefs()
  return {
    engine: p.engine,
    model: p.model,
    effort: p.effort,
    confirm: p.confirm,
    max_turns: p.maxTurns,
    instructions: p.instructions,
  }
}
