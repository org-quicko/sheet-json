import { useCallback, useState } from "react"
import { cn } from "../lib/utils"

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))

/** A panel width that is remembered between sessions. */
export function usePanelWidth(id: string, initial: number, min: number, max: number) {
  const storageKey = `sheet-tools:width:${id}`
  const [width, setWidthState] = useState(() => {
    try {
      const v = Number(localStorage.getItem(storageKey))
      return Number.isFinite(v) && v > 0 ? clamp(v, min, max) : initial
    } catch {
      return initial
    }
  })
  const setWidth = useCallback(
    (n: number) => {
      const w = clamp(Math.round(n), min, max)
      setWidthState(w)
      try {
        localStorage.setItem(storageKey, String(w))
      } catch {
        /* storage unavailable: width just isn't remembered */
      }
    },
    [storageKey, min, max],
  )
  return { width, setWidth, reset: () => setWidth(initial), min, max }
}

/**
 * The drag handle on the edge of a side panel, like the sashes in VS Code.
 * Drag with the mouse, nudge with the arrow keys, double-click to reset.
 * `edge` is the side of the panel the handle sits on: a panel on the left of the canvas has its handle on the right.
 */
export function ResizeHandle({ panel, edge, label }: { panel: ReturnType<typeof usePanelWidth>; edge: "left" | "right"; label: string }) {
  const [dragging, setDragging] = useState(false)
  const dir = edge === "right" ? 1 : -1
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={panel.min}
      aria-valuemax={panel.max}
      aria-valuenow={panel.width}
      tabIndex={0}
      title="Drag to resize · double-click to reset"
      className={cn(
        "absolute inset-y-0 z-20 w-1.5 cursor-col-resize touch-none outline-none transition-colors hover:bg-primary/40 focus-visible:bg-primary/60",
        edge === "right" ? "-right-[3px]" : "-left-[3px]",
        dragging && "bg-primary/60",
      )}
      onPointerDown={(e) => {
        e.preventDefault()
        const startX = e.clientX
        const startW = panel.width
        const el = e.currentTarget
        el.setPointerCapture(e.pointerId)
        setDragging(true)
        document.body.style.cursor = "col-resize"
        document.body.style.userSelect = "none"
        const move = (ev: PointerEvent) => panel.setWidth(startW + (ev.clientX - startX) * dir)
        const up = () => {
          el.removeEventListener("pointermove", move)
          el.removeEventListener("pointerup", up)
          el.removeEventListener("pointercancel", up)
          document.body.style.cursor = ""
          document.body.style.userSelect = ""
          setDragging(false)
        }
        el.addEventListener("pointermove", move)
        el.addEventListener("pointerup", up)
        el.addEventListener("pointercancel", up)
      }}
      onDoubleClick={panel.reset}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 48 : 16
        if (e.key === "ArrowRight") (e.preventDefault(), panel.setWidth(panel.width + step * dir))
        else if (e.key === "ArrowLeft") (e.preventDefault(), panel.setWidth(panel.width - step * dir))
        else if (e.key === "Home") (e.preventDefault(), panel.reset())
      }}
    />
  )
}
