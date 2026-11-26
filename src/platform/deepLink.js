// 记录深链（2026-11-26）：通知里的「#12」链接形如 <平台>/#/<表 slug>/<记录 id>，
// 打开（或登录后）宿主切到该表模块，表的渲染器用 useDeepLink(slug) 取到 id
// 打开详情。hash 路由不需要 nginx 配合；取走后清掉 hash，刷新不会重复弹出。

import { useEffect, useSyncExternalStore } from "react"

const HASH_RE = /^#\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)\/?$/

let pending = null // {slug, id}
const listeners = new Set()

function emit() {
  for (const fn of listeners) fn()
}

// parseDeepLink reads the current location hash; null when it is not a record link.
export function parseDeepLink(hash = window.location.hash) {
  const m = HASH_RE.exec(hash || "")
  return m ? { slug: m[1], id: m[2] } : null
}

// captureDeepLink moves a record link from the URL into the pending slot.
export function captureDeepLink() {
  const link = parseDeepLink()
  if (!link) return null
  pending = link
  try {
    window.history.replaceState(null, "", window.location.pathname + window.location.search)
  } catch {
    /* ignore */
  }
  emit()
  return link
}

export function peekDeepLink() {
  return pending
}

// useDeepLink(slug, onOpen): calls onOpen(id) once for a pending link to that table.
export function useDeepLink(slug, onOpen) {
  const link = useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    () => pending,
  )
  useEffect(() => {
    if (link && link.slug === slug) {
      pending = null
      emit()
      onOpen(link.id)
    }
    // onOpen is intentionally not a dependency: it fires once per link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [link, slug])
}
