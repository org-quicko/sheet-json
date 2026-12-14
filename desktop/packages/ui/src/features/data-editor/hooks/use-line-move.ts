import { useState, type RefObject } from "react"
import { useStore } from "#stores/workspace"
import { moveColumnTo, moveRowsTo } from "../actions"
import { ROW_H } from "../utils/layout"
import type { Rect, SelMode } from "../utils/selection"

interface LineMoveParams {
  file: string
  mode: SelMode
  rect: Rect
  nRows: number
  nCols: number
  /** Last row index including the empty rows below the data. */
  maxR: number
  gridRef: RefObject<HTMLDivElement | null>
  scrollRef: RefObject<HTMLDivElement | null>
  headRef: RefObject<HTMLDivElement | null>
  /** Finishes a cell edit in progress, if any. */
  commitEdit: () => void
}

/**
 * Press a row number or column header to select it; press and drag to move it.
 * Pointer events (not HTML5 drag and drop) so it behaves the same in every browser and in Electron.
 */
export function useLineMove({ file, mode, rect, nRows, nCols, maxR, gridRef, scrollRef, headRef, commitEdit }: LineMoveParams) {
  const setSel = useStore((s) => s.setSel)
  /** Where the drop line is drawn while a move is in progress. */
  const [moveUi, setMoveUi] = useState<{ kind: "row" | "col"; dest: number } | null>(null)

  /** Selects the pressed row or column (keeping a selection it is already part of) and returns what would move. */
  const pressLine = (kind: "row" | "col", idx: number): [number, number] => {
    let a = idx
    let b = idx
    if (kind === "row") {
      if (mode === "row" && idx >= rect.r1 && idx <= rect.r2) ((a = rect.r1), (b = rect.r2))
      setSel(file, { mode: "row", r: a, c: 0, fr: b, fc: Math.max(0, nCols - 1) })
    } else setSel(file, { mode: "col", c: a, r: 0, fc: a, fr: Math.max(0, nRows - 1) })
    gridRef.current?.focus({ preventScroll: true })
    return [a, b]
  }
  /** Pressing a row number or column header and dragging more than a few pixels moves it; a plain click just selects. */
  const pressToMove = (kind: "row" | "col", idx: number, e: React.PointerEvent) => {
    if (e.button !== 0 || e.shiftKey) return
    if ((e.target as HTMLElement).closest('[role="separator"],select,input')) return
    commitEdit()
    const [a, b] = pressLine(kind, idx)
    const sx = e.clientX
    const sy = e.clientY
    const stop = () => {
      window.removeEventListener("pointermove", mv)
      window.removeEventListener("pointerup", stop)
      window.removeEventListener("pointercancel", stop)
    }
    const mv = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return
      stop()
      beginMove(kind, a, b)
    }
    window.addEventListener("pointermove", mv)
    window.addEventListener("pointerup", stop)
    window.addEventListener("pointercancel", stop)
  }
  const beginMove = (kind: "row" | "col", a: number, b: number) => {
    let dest: number | null = null
    const compute = (ev: PointerEvent): number => {
      if (kind === "row") {
        const box = scrollRef.current!.getBoundingClientRect()
        const y = ev.clientY - box.top + scrollRef.current!.scrollTop
        return Math.max(0, Math.min(maxR + 1, Math.round(y / ROW_H)))
      }
      const heads = Array.from(headRef.current?.querySelectorAll<HTMLElement>('[role="columnheader"]') ?? [])
      let d = nCols
      for (let i = 0; i < Math.min(nCols, heads.length); i++) {
        const br = heads[i]!.getBoundingClientRect()
        if (ev.clientX < br.left + br.width / 2) {
          d = i
          break
        }
      }
      return d
    }
    const onMove = (ev: PointerEvent) => {
      dest = compute(ev)
      setMoveUi({ kind, dest })
      const sc = scrollRef.current
      if (sc) {
        const box = sc.getBoundingClientRect()
        if (kind === "row") sc.scrollTop += ev.clientY < box.top + 24 ? -18 : ev.clientY > box.bottom - 24 ? 18 : 0
        else sc.scrollLeft += ev.clientX < box.left + 24 ? -18 : ev.clientX > box.right - 24 ? 18 : 0
      }
    }
    const done = () => {
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", cancel)
      document.body.style.cursor = ""
      setMoveUi(null)
    }
    const up = () => {
      done()
      if (dest === null) return
      if (kind === "row") moveRowsTo(file, a, b, dest)
      else moveColumnTo(file, a, dest)
    }
    const cancel = () => done()
    document.body.style.cursor = "grabbing"
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", cancel)
  }

  return { moveUi, pressToMove }
}
