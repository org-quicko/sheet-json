import { Check, List, Plus, Table2, ArrowDownAZ, ArrowDownToLine, ArrowLeftToLine, ArrowRightToLine, ArrowUpToLine, ArrowUpZA, Copy, Eraser, Pencil, Trash2 } from "lucide-react"
import { FIELD_TYPES, type FieldType, type SheetData } from "@sheet-tools/core"
import { useStore } from "#stores/workspace"
import type { MenuItem } from "#components/context-menu"
import { changeColumnType } from "../api/schema-sync"
import { deleteDataBlock, promptAddBlock, promptRenameBlock, clearRange, duplicateColumn, duplicateRow, insertColumnAt, insertRowAt, moveColumnTo, moveRowsTo, removeColumns, removeRows, sortByColumn } from "../actions"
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
  /** Opens the field dialog for a column. */
  editField: (col: number) => void
  /** Set when the data is an instance of a model: columns are the model's fields, changed through it. */
  bound?: { changeType(name: string, type: FieldType): void }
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
  if (g.bound) {
    return [
      ...sortMenuItems(q, g),
      "separator",
      { label: "Edit field in model…", icon: <Pencil />, keys: "F2", disabled: nSelCols > 1, run: () => g.editField(q.c1) },
      "separator",
      ...FIELD_TYPES.map((t): MenuItem => ({ label: `Type: ${t}`, icon: t === current ? <Check /> : <span className="size-3.5" />, disabled: nSelCols > 1, run: () => g.bound!.changeType(first.name, t) })),
      "separator",
      { label: "Clear contents", icon: <Eraser />, run: () => clearRange(file) },
    ]
  }
  return [
    ...sortMenuItems(q, g),
    "separator",
    { label: "Insert column left", icon: <ArrowLeftToLine />, run: () => insertColumnAt(file, q.c1) },
    { label: "Insert column right", icon: <ArrowRightToLine />, run: () => insertColumnAt(file, q.c2 + 1) },
    { label: "Duplicate column", icon: <Copy />, disabled: nSelCols > 1, run: () => duplicateColumn(file, q.c1) },
    { label: "Move column left", icon: <ArrowLeftToLine />, disabled: nSelCols > 1 || q.c1 === 0, run: () => moveColumnTo(file, q.c1, q.c1 - 1) },
    { label: "Move column right", icon: <ArrowRightToLine />, disabled: nSelCols > 1 || q.c1 >= nCols - 1, run: () => moveColumnTo(file, q.c1, q.c1 + 2) },
    { label: "Edit field…", icon: <Pencil />, keys: "F2", disabled: nSelCols > 1, run: () => g.editField(q.c1) },
    "separator",
    ...FIELD_TYPES.map((t): MenuItem => ({
      label: `Type: ${t}`,
      icon: t === current ? <Check /> : <span className="size-3.5" />,
      run: () => void (async () => { for (let i = q.c1; i <= q.c2; i++) changeColumnType(file, sheetIdx, blockIdx, i, t) })(),
    })),
    "separator",
    { label: "Clear contents", icon: <Eraser />, run: () => clearRange(file) },
    { label: nSelCols > 1 ? `Delete ${nSelCols} columns` : "Delete column", icon: <Trash2 />, danger: true, run: () => removeColumns(file, q.c1, q.c2) },
  ]
}

/** "New table" / "New list" entries, shared by the block switcher and the + button. */
export function newBlockItems(file: string): MenuItem[] {
  return [
    { label: "New table…", icon: <Table2 />, run: () => promptAddBlock(file, "table") },
    { label: "New list…", icon: <List />, run: () => promptAddBlock(file, "list") },
  ]
}

/** The block switcher: every block of the sheet, then new, rename and delete. */
export function blockMenuItems(file: string, sheet: SheetData, current: number): MenuItem[] {
  return [
    ...sheet.blocks.map((b, i): MenuItem => ({
      label: `${b.name}  ·  ${b["@entity"]}`,
      icon: i === current ? <Check /> : b["@entity"] === "list" ? <List /> : <Table2 />,
      run: () => useStore.getState().setSel(file, { block: i, r: 0, c: 0 }),
    })),
    "separator",
    ...newBlockItems(file).map((item) => (typeof item === "string" ? item : { ...item, icon: <Plus /> })),
    "separator",
    { label: "Rename current block…", icon: <Pencil />, run: () => promptRenameBlock(file, current) },
    { label: "Delete current block", icon: <Trash2 />, danger: true, run: () => deleteDataBlock(file, current) },
  ]
}
