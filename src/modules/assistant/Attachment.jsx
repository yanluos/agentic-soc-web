// One attachment of a chat message or of the composer: images render as a
// thumbnail (fetched from the caller's own uploads with the JWT, since an
// <img src> cannot carry the Authorization header), everything else as a
// name chip. A file the caller may not read — another on-call's upload in a
// shared case session — falls back to the chip.

import { useEffect, useState } from "react"
import { Paperclip, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { authHeaders } from "@/lib/jwt.js"
import { cn } from "@/lib/utils.js"

const IMAGE_RE = /\.(png|jpe?g|gif|webp)$/i

export const isImagePath = (p) => IMAGE_RE.test(String(p || ""))
const baseName = (p) => String(p || "").split("/").pop()

// path → Promise<object URL>. Kept for the page's lifetime: the same few
// thumbnails are re-rendered on every streamed token.
const blobCache = new Map()

function loadBlobUrl(path) {
  let hit = blobCache.get(path)
  if (!hit) {
    hit = fetch(`/agent/download?path=${encodeURIComponent(path)}`, { headers: authHeaders() })
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status))
        return r.blob()
      })
      .then((b) => URL.createObjectURL(b))
    hit.catch(() => blobCache.delete(path))
    blobCache.set(path, hit)
  }
  return hit
}

function useBlobUrl(path, enabled) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    if (!enabled || !path) return undefined
    let live = true
    setUrl(null)
    loadBlobUrl(path).then(
      (u) => live && setUrl(u),
      () => live && setUrl(null),
    )
    return () => {
      live = false
    }
  }, [path, enabled])
  return url
}

// size "sm" = composer strip, "md" = inside the conversation.
export function Attachment({ path, name, size = "md", onRemove }) {
  const label = name || baseName(path)
  const image = isImagePath(path || label)
  const url = useBlobUrl(path, image)

  if (image && url) {
    return (
      <span className="group relative inline-flex">
        <a href={url} target="_blank" rel="noreferrer" title={`${label}（点击查看原图）`}>
          <img
            src={url}
            alt={label}
            className={cn(
              "rounded-md border border-border/60 bg-muted object-cover",
              size === "sm" ? "size-14" : "max-h-40 max-w-64",
            )}
          />
        </a>
        {onRemove ? (
          <button
            type="button"
            aria-label={`移除 ${label}`}
            onClick={onRemove}
            className="absolute -top-1.5 -right-1.5 flex size-4 items-center justify-center rounded-full bg-foreground text-background"
          >
            <X className="size-3" />
          </button>
        ) : null}
      </span>
    )
  }

  return (
    <Badge variant={onRemove ? "secondary" : "outline"} className="gap-1">
      <Paperclip className="size-3" />
      <span className="max-w-48 truncate">{label}</span>
      {onRemove ? (
        <button type="button" aria-label={`移除 ${label}`} onClick={onRemove}>
          <X className="size-3" />
        </button>
      ) : null}
    </Badge>
  )
}

// Files carried by a paste, or null when the clipboard holds none (plain
// text pastes must keep their default behaviour).
export function pastedFiles(event) {
  const files = [...(event.clipboardData?.files || [])]
  return files.length ? files : null
}
