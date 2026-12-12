import type React from "react"
import { useStore } from "#stores/workspace"
import { clearRange } from "../actions"
import type { SelMode } from "./selection"
import type { GridCol } from "./values"

/** Everything the grid's key handler reads and does. */
export interface GridKeyContext {
  file: string
  /** A cell is being edited: the editor input handles keys itself. */
  editing: boolean
  isList: boolean
  cols: GridCol[]
  /** The single selected column, when a whole column is selected. */
  colSel: number | null
  mode: SelMode
  /** More than one cell is selected. */
  multi: boolean
  /** The active cell. */
  r: number
  c: number
  nRows: number
  nCols: number
  maxR: number
  maxC: number
  /** Far corner of the selection, as stored in the document. */
  sel: { fr?: number; fc?: number }
  move: (dr: number, dc: number) => void
  startEdit: (initial?: string) => void
  renameColumn: (col: number, name: string) => void
  scrollToRow: (row: number) => void
}

/** Spreadsheet keyboard model: arrows, Shift+arrows, Home/End, Tab, Enter, F2, Delete, Ctrl+A and typing to edit. */
export function handleGridKey(e: React.KeyboardEvent, g: GridKeyContext) {
const { file, editing, isList, cols, colSel, mode, multi, r, c, nRows, nCols, maxR, maxC, sel, move, startEdit, renameColumn, scrollToRow } = g
const setSel = useStore.getState().setSel
  if (editing) return
  if (e.key === "F2" && colSel !== null && !isList && cols[colSel]) {
    e.preventDefault()
    return renameColumn(colSel, cols[colSel]?.name ?? "")
  }
  const mod = e.metaKey || e.ctrlKey
  if (e.altKey) return
  if (mod && e.key.toLowerCase() === "a") {
    e.preventDefault()
    return setSel(file, { mode: "cell", r: 0, c: 0, fr: Math.max(0, nRows - 1), fc: Math.max(0, nCols - 1) })
  }
  if (e.key === "Escape" && multi) return setSel(file, { r, c })
  // Shift+arrows grow the selection from the active cell (rows only for a row selection, columns only for a column selection).
  if (e.shiftKey && !mod && e.key.startsWith("Arrow")) {
    e.preventDefault()
    const fr = Math.min(sel.fr ?? r, maxR)
    const fc = Math.min(sel.fc ?? c, maxC)
    const dr = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0
    const dc = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0
    const nfr = mode === "col" ? fr : Math.max(0, Math.min(maxR, fr + dr))
    const nfc = mode === "row" ? fc : Math.max(0, Math.min(maxC, fc + dc))
    scrollToRow(nfr)
    return setSel(file, { mode, fr: nfr, fc: nfc })
  }
  switch (e.key) {
    case "ArrowDown":
      e.preventDefault()
      return mod ? setSel(file, { r: Math.max(0, nRows - 1) }) : move(1, 0)
    case "ArrowUp":
      e.preventDefault()
      return mod ? setSel(file, { r: 0 }) : move(-1, 0)
    case "ArrowRight":
      e.preventDefault()
      return mod ? setSel(file, { c: Math.max(0, nCols - 1) }) : move(0, 1)
    case "ArrowLeft":
      e.preventDefault()
      return mod ? setSel(file, { c: 0 }) : move(0, -1)
    case "Home":
      e.preventDefault()
      return setSel(file, mod ? { r: 0, c: 0 } : { c: 0 })
    case "End":
      e.preventDefault()
      return setSel(file, mod ? { r: Math.max(0, nRows - 1), c: Math.max(0, nCols - 1) } : { c: Math.max(0, nCols - 1) })
    case "PageDown":
      e.preventDefault()
      return move(10, 0)
    case "PageUp":
      e.preventDefault()
      return move(-10, 0)
    case "Tab":
      e.preventDefault()
      if (e.shiftKey) return c > 0 ? move(0, -1) : r > 0 && setSel(file, { r: r - 1, c: maxC })
      return c < maxC ? move(0, 1) : r < maxR && setSel(file, { r: r + 1, c: 0 })
    case "Enter":
      if (mod) return
      e.preventDefault()
      return startEdit()
    case "F2":
      e.preventDefault()
      return startEdit()
    case "Delete":
    case "Backspace":
      if (mod) return
      e.preventDefault()
      return clearRange(file)
  }
  if (!mod && e.key.length === 1 && e.key !== "?") {
    e.preventDefault()
    startEdit(e.key)
  }
}
