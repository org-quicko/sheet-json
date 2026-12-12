import { ArrowDownAZ, ArrowDownToLine, ArrowLeftToLine, ArrowRightToLine, ArrowUpToLine, ArrowUpZA, Check, Copy, Eraser, Pencil, Trash2 } from "lucide-react"
import { FIELD_TYPES } from "@sheet-tools/core"
import { useStore } from "#stores/workspace"
import type { MenuItem } from "#components/context-menu"
import { changeColumnType } from "../api/schema-sync"
import { clearRange, duplicateColumn, duplicateRow, insertColumnAt, insertRowAt, moveColumnTo, moveRowsTo, removeColumns, removeRows, sortByColumn } from "../actions"
import type { GridCol } from "../utils/values"
import type { Rect } from "../utils/selection"

/** What the right-click menus of the grid need to know about the block being edited. */
export interface GridMenuContext {
  file: string
  isList: boolean
  nRows: number
  nCols: number
  /** Last row index including the empty rows below the data. */
  maxR: number
  cols: GridCol[]
  /** Types inferred from the values, shown while the block has no schema. */
  inferred: { type?: string }[]
  sheetIdx: number
  blockIdx: number
  renameColumn: (col: number, name: string) => void
}

/** Right-click menu of a row (or item): insert, duplicate, move, clear, delete. */
export function rowMenuItems(q: Rect, g: GridMenuContext): MenuItem[] {
  const { file, isList, nRows, maxR } = g
  const setSel = useStore.getState().setSel
  const word = isList ? "item" : "row"
const nSelRows = q.r2 - q.r1 + 1
// Rows below the data are empty placeholders: inserting or duplicating there changes nothing, so no empty rows are created.
const placeholder = q.r1 >= nRows
return [
  { label: `Insert ${word} above`, icon: <ArrowUpToLine />, run: () => (placeholder ? setSel(file, { r: q.r1 }) : insertRowAt(file, q.r1)) },
  { label: `Insert ${word} below`, icon: <ArrowDownToLine />, keys: "$mod+Enter", run: () => (placeholder ? setSel(file, { r: q.r1 }) : insertRowAt(file, q.r2 + 1)) },
  { label: `Duplicate ${word}`, icon: <Copy />, disabled: nSelRows > 1 || placeholder, run: () => duplicateRow(file, q.r1) },
  { label: `Move ${word}${nSelRows > 1 ? "s" : ""} up`, icon: <ArrowUpToLine />, disabled: q.r1 === 0, run: () => moveRowsTo(file, q.r1, q.r2, q.r1 - 1) },
  { label: `Move ${word}${nSelRows > 1 ? "s" : ""} down`, icon: <ArrowDownToLine />, disabled: q.r2 >= maxR || placeholder, run: () => moveRowsTo(file, q.r1, q.r2, q.r2 + 2) },
  "separator",
  { label: "Clear contents", icon: <Eraser />, run: () => clearRange(file) },
  { label: nSelRows > 1 ? `Delete ${nSelRows} ${word}s` : `Delete ${word}`, icon: <Trash2 />, keys: "$mod+Shift+Backspace", danger: true, run: () => removeRows(file, q.r1, q.r2) },
]
}

/** Sort A to Z / Z to A by the column of the selection. */
export function sortMenuItems(q: Rect, g: GridMenuContext): MenuItem[] {
  const { file } = g
  return [
  { label: "Sort A → Z", icon: <ArrowDownAZ />, run: () => sortByColumn(file, q.c1, 1) },
  { label: "Sort Z → A", icon: <ArrowUpZA />, run: () => sortByColumn(file, q.c1, -1) },
  ]
}

/** Right-click menu of a column header. */
export function columnMenuItems(q: Rect, g: GridMenuContext): MenuItem[] {
  const { file, isList, nCols, cols, inferred, sheetIdx, blockIdx } = g
  const nSelCols = q.c2 - q.c1 + 1
  if (isList) return sortMenuItems(q, g)
  const first = cols[q.c1]!
  const current = first.type ?? inferred[q.c1]?.type ?? "string"
  return [
    ...sortMenuItems(q, g),
    "separator",
    { label: "Insert column left", icon: <ArrowLeftToLine />, run: () => insertColumnAt(file, q.c1) },
    { label: "Insert column right", icon: <ArrowRightToLine />, run: () => insertColumnAt(file, q.c2 + 1) },
    { label: "Duplicate column", icon: <Copy />, disabled: nSelCols > 1, run: () => duplicateColumn(file, q.c1) },
    { label: "Move column left", icon: <ArrowLeftToLine />, disabled: nSelCols > 1 || q.c1 === 0, run: () => moveColumnTo(file, q.c1, q.c1 - 1) },
    { label: "Move column right", icon: <ArrowRightToLine />, disabled: nSelCols > 1 || q.c1 >= nCols - 1, run: () => moveColumnTo(file, q.c1, q.c1 + 2) },
    { label: "Rename…", icon: <Pencil />, keys: "F2", disabled: nSelCols > 1, run: () => g.renameColumn(q.c1, first.name) },
    "separator",
    ...FIELD_TYPES.map((t): MenuItem => ({
      label: `Type: ${t}`,
      icon: t === current ? <Check /> : <span className="size-3.5" />,
      run: () => void (async () => { for (let i = q.c1; i <= q.c2; i++) await changeColumnType(file, sheetIdx, blockIdx, i, t) })(),
    })),
    "separator",
    { label: "Clear contents", icon: <Eraser />, run: () => clearRange(file) },
    { label: nSelCols > 1 ? `Delete ${nSelCols} columns` : "Delete column", icon: <Trash2 />, danger: true, run: () => removeColumns(file, q.c1, q.c2) },
  ]
}
