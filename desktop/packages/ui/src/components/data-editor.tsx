import { useEffect, useMemo, useRef, useState } from "react"
import { useVirtualizer } from "@tanstack/react-virtual"
import { AlertCircle, ArrowDownAZ, ArrowDownToLine, GripVertical, ArrowDownUp, ArrowLeftToLine, ArrowRightToLine, ArrowUpToLine, ArrowUpZA, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ChevronsDown, Check, ClipboardPaste, Copy, Eraser, FileJson, List, Pencil, Plus, Scissors, Table2, Trash2 } from "lucide-react"
import { FIELD_TYPES, inferWorkbookDef, type BlockData, type BlockDef, type CellIssue, type FieldType } from "@sheet-tools/core"
import { useStore, type Doc } from "../lib/store"
import { addDataSheet, clearRange, moveColumnTo, moveRowsTo, sortByColumn, copyCell, removeColumns, selectedRect, dataSheetNameError, deleteDataSheet, duplicateColumn, duplicateDataSheet, duplicateRow, insertColumnAt, insertRowAt, renameDataSheet, editCell, editHeader, jumpToProblem, pasteCells, removeRows } from "../lib/actions"
import { blockDefOf, cellValue, displayValue, gridCols, issueMap, rowCount, selRect, toTsv, validateWithSchemas } from "../lib/grid"
import { cn, formatKeys } from "../lib/utils"
import { Badge, Button, Kbd } from "./ui"
import { ContextMenu, useContextMenu, type MenuItem } from "./context-menu"
import { InlineRename } from "./inline-rename"

const ROW_H = 30
/** Empty rows and columns shown beyond the data, like a spreadsheet. Typing into one adds it to the block. */
const GHOST_ROWS = 30
const GHOST_COLS = 4

/** Sheets as tabs along the bottom of the canvas, like Excel or Google Sheets. */
function SheetTabs({ doc }: { doc: Doc }) {
  const data = doc.data!
  const setSel = useStore((s) => s.setSel)
  const { menu, open, close } = useContextMenu()
  const [renaming, setRenaming] = useState<number | null>(null)
  const active = Math.min(doc.sel.sheet, data.sheets.length - 1)
  const go = (next: number) => {
    const to = Math.max(0, Math.min(data.sheets.length - 1, next))
    setSel(doc.file, { sheet: to, block: 0, r: 0, c: 0 })
  }
  useEffect(() => {
    document.getElementById(`sheet-tab-${active}`)?.scrollIntoView?.({ block: "nearest", inline: "nearest" })
  }, [active, data.sheets.length])
  const navBtn = "flex w-7 shrink-0 items-center justify-center border-r border-border text-muted-foreground hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
  const items = (i: number) => [
    { label: "Rename", icon: <Pencil className="size-3.5" />, keys: "F2", run: () => setRenaming(i) },
    { label: "Duplicate", icon: <Copy className="size-3.5" />, run: () => duplicateDataSheet(doc.file, i) },
    "separator" as const,
    { label: "Delete", icon: <Trash2 className="size-3.5" />, danger: true, disabled: data.sheets.length < 2, run: () => deleteDataSheet(doc.file, i) },
  ]
  return (
    <div className="flex shrink-0 items-stretch border-t border-border bg-muted text-xs" data-testid="sheet-tabs">
      <ContextMenu menu={menu} onClose={close} />
      <button type="button" aria-label="Previous sheet" title="Previous sheet" className={navBtn} disabled={active <= 0} onClick={() => go(active - 1)}>
        <ChevronLeft className="size-4" />
      </button>
      <button type="button" aria-label="Next sheet" title="Next sheet" className={navBtn} disabled={active >= data.sheets.length - 1} onClick={() => go(active + 1)}>
        <ChevronRight className="size-4" />
      </button>
      <button
        type="button"
        aria-label="Add sheet"
        title="Add sheet"
        className="flex w-9 shrink-0 items-center justify-center border-r border-border text-muted-foreground hover:bg-accent hover:text-foreground"
        onClick={() => addDataSheet(doc.file)}
      >
        <Plus className="size-4" />
      </button>
      <div
        role="tablist"
        aria-label="Sheets"
        className="flex min-w-0 flex-1 items-stretch overflow-x-auto"
        onKeyDown={(e) => {
          if (renaming !== null) return
          if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
            e.preventDefault()
            const next = Math.max(0, Math.min(data.sheets.length - 1, active + (e.key === "ArrowRight" ? 1 : -1)))
            setSel(doc.file, { sheet: next, block: 0, r: 0, c: 0 })
            requestAnimationFrame(() => document.getElementById(`sheet-tab-${next}`)?.focus())
          } else if (e.key === "F2") {
            e.preventDefault()
            setRenaming(active)
          }
        }}
      >
        {data.sheets.map((s, i) =>
          renaming === i ? (
            <div key={i} className="flex min-w-[96px] items-center border-r border-border bg-background px-2">
              <InlineRename
                value={s.name}
                aria-label="Sheet name"
                validate={(n) => dataSheetNameError(data, n, i)}
                onCommit={(n) => (renameDataSheet(doc.file, i, n), setRenaming(null))}
                onCancel={() => setRenaming(null)}
              />
            </div>
          ) : (
            <button
              key={i}
              id={`sheet-tab-${i}`}
              role="tab"
              aria-selected={i === active}
              tabIndex={i === active ? 0 : -1}
              title={`${s.name} (double-click to rename)`}
              className={cn(
                "max-w-[220px] shrink-0 truncate border-r border-border px-4 py-2 outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                i === active ? "border-t-2 border-t-primary bg-background font-semibold text-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
              onClick={() => setSel(doc.file, { sheet: i, block: 0, r: 0, c: 0 })}
              onDoubleClick={() => setRenaming(i)}
              onContextMenu={(e) => (setSel(doc.file, { sheet: i, block: 0, r: 0, c: 0 }), open(e, items(i)))}
            >
              {s.name}
            </button>
          ),
        )}
      </div>
      <span className="flex shrink-0 items-center px-3 text-muted-foreground">{data.sheets.length} {data.sheets.length === 1 ? "sheet" : "sheets"}</span>
    </div>
  )
}

function itemType(block: BlockData, r: number, bdef: BlockDef | undefined): string | undefined {
  if (block["@entity"] !== "list" || bdef?.kind !== "list") return undefined
  const key = Object.keys(block.items[r] ?? {})[0]
  return bdef.items.find((i) => i.name === key)?.type
}

export function DataEditor({ doc, issues, schemaFile }: { doc: Doc; issues: CellIssue[]; schemaFile?: string }) {
  const data = doc.data!
  const schemas = useStore((s) => s.schemas)
  const setSel = useStore((s) => s.setSel)
  const focusTick = useStore((s) => s.focusTick)
  const newSchemaFromData = useStore((s) => s.newSchemaFromData)
  const sheetIdx = Math.min(doc.sel.sheet, data.sheets.length - 1)
  const sheet = data.sheets[sheetIdx]
  const blockIdx = Math.min(doc.sel.block, (sheet?.blocks.length ?? 1) - 1)
  const block = sheet?.blocks[blockIdx]
  const def = useMemo(() => validateWithSchemas(data, schemas).def, [data, schemas])
  const bdef = block && sheet ? blockDefOf(def, sheet.name, block.name) : undefined
  const cols = useMemo(() => (block ? gridCols(block, bdef) : []), [block, bdef])
  // Without a schema the header shows the type inferred from the values.
  const inferred = useMemo(() => {
    if (!block || !sheet || block["@entity"] !== "table" || bdef) return []
    const bd = inferWorkbookDef({ ...data, sheets: [{ ...sheet, blocks: [block] }] }).sheets[0]?.blocks[0]
    return bd?.kind === "table" ? bd.columns : []
  }, [block, sheet, data, bdef])
  const nRows = block ? rowCount(block) : 0
  const nCols = cols.length
  const ghostCols = block?.["@entity"] === "list" ? 0 : GHOST_COLS
  const allCols = nCols + ghostCols
  const maxR = nRows + GHOST_ROWS - 1
  const maxC = allCols - 1
  const isList = block?.["@entity"] === "list"
  // A list opens pre-filled with the schema's keys (empty values), so there is only the values left to fill in.
  const populate = useStore((s) => s.populateListKeys)
  const listSig = bdef?.kind === "list" ? bdef.items.map((i) => i.name).join("\u0000") : ""
  useEffect(() => {
    if (isList && listSig) populate(doc.file, doc.sel.sheet, doc.sel.block)
  }, [isList, listSig, doc.file, doc.sel.sheet, doc.sel.block, block, populate])
  // Column widths the user dragged, remembered per file, sheet and block. Columns never resized stay flexible.
  const colKey = `sheet-tools:cols:${doc.file}:${sheet?.name}:${block?.name}`
  const [widths, setWidths] = useState<number[]>([])
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(colKey) ?? "[]")
      setWidths(Array.isArray(saved) ? saved.filter((n) => typeof n === "number") : [])
    } catch {
      setWidths([])
    }
  }, [colKey])
  const setColWidth = (i: number, w: number | undefined) => {
    const next = [...widths]
    next[i] = w as number
    setWidths(next)
    try {
      localStorage.setItem(colKey, JSON.stringify(next.map((n) => n ?? null)))
    } catch {
      /* not remembered */
    }
  }
  const flexDefault = isList ? ["minmax(160px, 280px)", "minmax(200px, 1fr)"] : []
  const minDefault = isList ? [160, 200] : []
  const tmpl = `48px ${Array.from({ length: allCols }, (_, i) => (widths[i] ? `${widths[i]}px` : (flexDefault[i] ?? "minmax(150px, 1fr)"))).join(" ")}`
  const totalWidth = 48 + Array.from({ length: allCols }).reduce<number>((sum, _, i) => sum + (widths[i] || (minDefault[i] ?? 150)), 0)
  const headRef = useRef<HTMLDivElement>(null)
  const errs = useMemo(() => (sheet && block ? issueMap(issues, sheet.name, block.name) : new Map<string, string>()), [issues, sheet, block])

  const r = Math.min(doc.sel.r, maxR)
  const c = Math.min(doc.sel.c, maxC)

  type Edit = { r: number; c: number; value: string } | null
  const [editing, setEditingState] = useState<Edit>(null)
  const editRef = useRef<Edit>(null)
  const setEditing = (v: Edit) => {
    editRef.current = v
    setEditingState(v)
  }
  const { menu, open: openMenu, close: closeMenu } = useContextMenu()
  // Selection is kept in the document (so copy, clear and delete can act on it): the active cell is the anchor, fr/fc the far corner.
  const mode = doc.sel.mode ?? "cell"
  const rect = selRect({ r, c, fr: doc.sel.fr === undefined ? undefined : Math.min(doc.sel.fr, maxR), fc: doc.sel.fc === undefined ? undefined : Math.min(doc.sel.fc, maxC), mode }, nRows, nCols)
  const multi = rect.r1 !== rect.r2 || rect.c1 !== rect.c2 || mode !== "cell"
  const nSelRows = rect.r2 - rect.r1 + 1
  const inRect = (ri: number, ci: number) => ri >= rect.r1 && ri <= rect.r2 && ci >= rect.c1 && ci <= rect.c2
  const multiOrSel = multi
  const colSel = mode === "col" && rect.c1 === rect.c2 ? rect.c1 : null
  // Moving rows or columns with the grip handles. Pointer events (not HTML5 drag and drop) so it behaves the same in every browser and in Electron.
  const [moveUi, setMoveUi] = useState<{ kind: "row" | "col"; dest: number } | null>(null)
  const dragRef = useRef<"cell" | "row" | "col" | null>(null)
  useEffect(() => {
    const up = () => (dragRef.current = null)
    window.addEventListener("mouseup", up)
    return () => window.removeEventListener("mouseup", up)
  }, [])
  const changeColumnType = useStore((s) => s.changeColumnType)
  const [headEdit, setHeadEdit] = useState<{ c: number; value: string } | null>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const virtualizer = useVirtualizer({ count: nRows + GHOST_ROWS, getScrollElement: () => scrollRef.current, estimateSize: () => ROW_H, overscan: 12 })

  useEffect(() => {
    gridRef.current?.focus({ preventScroll: true })
  }, [focusTick, doc.file])
  useEffect(() => {
    setEditing(null)
    setHeadEdit(null)
  }, [doc.file, sheetIdx, blockIdx])
  useEffect(() => {
    virtualizer.scrollToIndex(r, { align: "auto" })
  }, [r, nRows, virtualizer])

  if (!sheet || !block)
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 p-8 text-muted-foreground">{sheet ? `Sheet “${sheet.name}” has no blocks yet. Add tables or lists to the schema, then add rows here.` : "This workbook has no sheets. Use + to add one."}</div>
        <SheetTabs doc={doc} />
      </div>
    )

  const commitHead = () => {
    const h = headEdit
    setHeadEdit(null)
    if (h && h.value.trim() && h.value.trim() !== cols[h.c]?.name) editHeader(doc.file, h.c, h.value)
    gridRef.current?.focus({ preventScroll: true })
  }
  const word = isList ? "item" : "row"
  const rowItems = (q = rect): MenuItem[] => {
  const nSelRows = q.r2 - q.r1 + 1
  return [
    { label: `Insert ${word} above`, icon: <ArrowUpToLine />, run: () => insertRowAt(doc.file, q.r1) },
    { label: `Insert ${word} below`, icon: <ArrowDownToLine />, keys: "$mod+Enter", run: () => insertRowAt(doc.file, q.r2 + 1) },
    { label: `Duplicate ${word}`, icon: <Copy />, disabled: nSelRows > 1, run: () => duplicateRow(doc.file, q.r1) },
    { label: `Move ${word}${nSelRows > 1 ? "s" : ""} up`, icon: <ArrowUpToLine />, disabled: q.r1 === 0, run: () => moveRowsTo(doc.file, q.r1, q.r2, q.r1 - 1) },
    { label: `Move ${word}${nSelRows > 1 ? "s" : ""} down`, icon: <ArrowDownToLine />, disabled: q.r2 >= nRows - 1, run: () => moveRowsTo(doc.file, q.r1, q.r2, q.r2 + 2) },
    "separator",
    { label: "Clear contents", icon: <Eraser />, run: () => clearRange(doc.file) },
    { label: nSelRows > 1 ? `Delete ${nSelRows} ${word}s` : `Delete ${word}`, icon: <Trash2 />, keys: "$mod+Shift+Backspace", danger: true, run: () => removeRows(doc.file, q.r1, q.r2) },
  ]
  }
  const sortItems = (q = rect): MenuItem[] => [
    { label: "Sort A → Z", icon: <ArrowDownAZ />, run: () => sortByColumn(doc.file, q.c1, 1) },
    { label: "Sort Z → A", icon: <ArrowUpZA />, run: () => sortByColumn(doc.file, q.c1, -1) },
  ]
  const colItems = (q = rect): MenuItem[] => {
    const nSelCols = q.c2 - q.c1 + 1
    if (isList) return sortItems(q)
    const first = cols[q.c1]!
    const current = first.type ?? inferred[q.c1]?.type ?? "string"
    return [
      ...sortItems(q),
      "separator",
      { label: "Insert column left", icon: <ArrowLeftToLine />, run: () => insertColumnAt(doc.file, q.c1) },
      { label: "Insert column right", icon: <ArrowRightToLine />, run: () => insertColumnAt(doc.file, q.c2 + 1) },
      { label: "Duplicate column", icon: <Copy />, disabled: nSelCols > 1, run: () => duplicateColumn(doc.file, q.c1) },
      { label: "Move column left", icon: <ArrowLeftToLine />, disabled: nSelCols > 1 || q.c1 === 0, run: () => moveColumnTo(doc.file, q.c1, q.c1 - 1) },
      { label: "Move column right", icon: <ArrowRightToLine />, disabled: nSelCols > 1 || q.c1 >= nCols - 1, run: () => moveColumnTo(doc.file, q.c1, q.c1 + 2) },
      { label: "Rename…", icon: <Pencil />, keys: "F2", disabled: nSelCols > 1, run: () => setHeadEdit({ c: q.c1, value: first.name }) },
      "separator",
      ...FIELD_TYPES.map((t): MenuItem => ({
        label: `Type: ${t}`,
        icon: t === current ? <Check /> : <span className="size-3.5" />,
        run: () => void (async () => { for (let i = q.c1; i <= q.c2; i++) await changeColumnType(doc.file, sheetIdx, blockIdx, i, t) })(),
      })),
      "separator",
      { label: "Clear contents", icon: <Eraser />, run: () => clearRange(doc.file) },
      { label: nSelCols > 1 ? `Delete ${nSelCols} columns` : "Delete column", icon: <Trash2 />, danger: true, run: () => removeColumns(doc.file, q.c1, q.c2) },
    ]
  }
  /** Selects a whole row or column (extending from the anchor with Shift, or while dragging). */
  const selectLine = (kind: "row" | "col", i: number, extend: boolean) => {
    if (kind === "row") {
      const anchor = extend && mode === "row" ? r : extend ? r : i
      setSel(doc.file, { mode: "row", r: anchor, c: 0, fr: i, fc: Math.max(0, nCols - 1) })
    } else {
      const anchor = extend ? c : i
      setSel(doc.file, { mode: "col", c: anchor, r: 0, fc: i, fr: Math.max(0, nRows - 1) })
    }
    gridRef.current?.focus({ preventScroll: true })
  }
  const selectRowAndMenu = (e: React.MouseEvent, ri: number) => {
    const keep = mode === "row" && ri >= rect.r1 && ri <= rect.r2
    if (!keep) selectLine("row", ri, false)
    openMenu(e, rowItems(keep ? rect : { r1: ri, r2: ri, c1: 0, c2: Math.max(0, nCols - 1) }))
  }
  const selectColAndMenu = (e: React.MouseEvent, ci: number) => {
    const keep = mode === "col" && ci >= rect.c1 && ci <= rect.c2
    if (!keep) selectLine("col", ci, false)
    openMenu(e, colItems(keep ? rect : { r1: 0, r2: Math.max(0, nRows - 1), c1: ci, c2: ci }))
  }
  /** Drag a row (or the selected rows) or a column by its grip: a line shows where it will land, releasing moves it. */
  const startMove = (kind: "row" | "col", idx: number, e: React.PointerEvent) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    if (editing) commit()
    const [a, b] = pressLine(kind, idx)
    beginMove(kind, a, b)
  }
  /** Selects the pressed row or column (keeping a selection it is already part of) and returns what would move. */
  const pressLine = (kind: "row" | "col", idx: number): [number, number] => {
    let a = idx
    let b = idx
    if (kind === "row") {
      if (mode === "row" && idx >= rect.r1 && idx <= rect.r2) ((a = rect.r1), (b = rect.r2))
      setSel(doc.file, { mode: "row", r: a, c: 0, fr: b, fc: Math.max(0, nCols - 1) })
    } else setSel(doc.file, { mode: "col", c: a, r: 0, fc: a, fr: Math.max(0, nRows - 1) })
    gridRef.current?.focus({ preventScroll: true })
    return [a, b]
  }
  /** Pressing a row number or column header and dragging more than a few pixels moves it; a plain click just selects. */
  const pressToMove = (kind: "row" | "col", idx: number, e: React.PointerEvent) => {
    if (e.button !== 0 || e.shiftKey) return
    if ((e.target as HTMLElement).closest('[role="separator"],select,input')) return
    if (editing) commit()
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
        return Math.max(0, Math.min(nRows, Math.round(y / ROW_H)))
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
      if (kind === "row") moveRowsTo(doc.file, a, b, dest)
      else moveColumnTo(doc.file, a, dest)
    }
    const cancel = () => done()
    document.body.style.cursor = "grabbing"
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", cancel)
  }
  /** Beyond the data there is nothing to select, but the menu still offers to add a row or paste. */
  const ghostItems = (): MenuItem[] => [
    { label: `Add ${word} at the end`, icon: <ArrowDownToLine />, run: () => insertRowAt(doc.file, nRows) },
    { label: "Paste", icon: <ClipboardPaste />, keys: "$mod+v", run: () => void pasteCells(doc.file) },
  ]
  const cellMenu = (e: React.MouseEvent, ri: number, ci: number) => {
    const inside = inRect(ri, ci)
    if (!inside) setSel(doc.file, { r: ri, c: ci })
    if (ri >= nRows) return openMenu(e, ghostItems())
    const q = inside ? rect : { r1: ri, r2: ri, c1: ci, c2: ci }
    const single = !inside || !multi
    const m = inside ? mode : "cell"
    openMenu(e, [
      { label: "Cut", icon: <Scissors />, keys: "$mod+x", run: () => void copyCell(doc.file, true) },
      { label: "Copy", icon: <Copy />, keys: "$mod+c", run: () => void copyCell(doc.file) },
      { label: "Paste", icon: <ClipboardPaste />, keys: "$mod+v", run: () => void pasteCells(doc.file) },
      ...(single || m !== "cell" ? [] : [{ label: "Clear contents", icon: <Eraser />, keys: "Delete", run: () => clearRange(doc.file) } as MenuItem]),
      // On a selected row (or column) the menu carries that row's (column's) commands too, wherever in it you click.
      ...(single || m === "row" ? (["separator", ...rowItems(single ? { ...q, c1: 0, c2: Math.max(0, nCols - 1) } : q)] as MenuItem[]) : []),
      ...(m === "col" && !isList && cols[ci] ? (["separator", ...colItems(q)] as MenuItem[]) : []),
    ])
  }
  /** A cell beyond the data: typing into it grows the block. */
  const isGhost = (ri: number, ci: number) => ri >= nRows || ci >= nCols
  const move = (dr: number, dc: number) => setSel(doc.file, { r: Math.max(0, Math.min(maxR, r + dr)), c: Math.max(0, Math.min(maxC, c + dc)) })
  const startEdit = (initial?: string) => {
    setEditing({ r, c, value: initial ?? (isGhost(r, c) ? "" : displayValue(cellValue(block, r, c))) })
  }
  const commit = (then?: () => void) => {
    const ed = editRef.current
    if (ed) {
      editRef.current = null
      const before = isGhost(ed.r, ed.c) ? "" : displayValue(cellValue(block, ed.r, ed.c))
      if (ed.value !== before) editCell(doc.file, ed.r, ed.c, ed.value)
      setEditingState(null)
    }
    then?.()
    gridRef.current?.focus({ preventScroll: true })
  }

  /** Width that fits the header and the first few hundred values of a column. */
  const fitWidth = (i: number): number => {
    const ctx = document.createElement("canvas").getContext("2d")
    if (!ctx) return 150
    ctx.font = "13px ui-sans-serif, system-ui, sans-serif"
    if (i >= nCols) return 150
    let max = ctx.measureText(isList ? (i === 0 ? "Key" : "Value") : (cols[i]?.name ?? "")).width + (isList || !cols[i]?.type ? 0 : 56)
    for (let r = 0; r < Math.min(nRows, 300); r++) {
      const v = cellValue(block, r, i)
      max = Math.max(max, ctx.measureText(v === null || v === undefined ? "null" : displayValue(v)).width)
    }
    return Math.max(60, Math.min(600, Math.ceil(max + 28)))
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (editing) return
    if (e.key === "F2" && colSel !== null && !isList && cols[colSel]) {
      e.preventDefault()
      return setHeadEdit({ c: colSel, value: cols[colSel]?.name ?? "" })
    }
    const mod = e.metaKey || e.ctrlKey
    if (e.altKey) return
    if (mod && e.key.toLowerCase() === "a") {
      e.preventDefault()
      return setSel(doc.file, { mode: "cell", r: 0, c: 0, fr: Math.max(0, nRows - 1), fc: Math.max(0, nCols - 1) })
    }
    if (e.key === "Escape" && multi) return setSel(doc.file, { r, c })
    // Shift+arrows grow the selection from the active cell (rows only for a row selection, columns only for a column selection).
    if (e.shiftKey && !mod && e.key.startsWith("Arrow")) {
      e.preventDefault()
      const fr = Math.min(doc.sel.fr ?? r, maxR)
      const fc = Math.min(doc.sel.fc ?? c, maxC)
      const dr = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0
      const dc = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0
      const nfr = mode === "col" ? fr : Math.max(0, Math.min(maxR, fr + dr))
      const nfc = mode === "row" ? fc : Math.max(0, Math.min(maxC, fc + dc))
      virtualizer.scrollToIndex(nfr, { align: "auto" })
      return setSel(doc.file, { mode, fr: nfr, fc: nfc })
    }
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault()
        return mod ? setSel(doc.file, { r: Math.max(0, nRows - 1) }) : move(1, 0)
      case "ArrowUp":
        e.preventDefault()
        return mod ? setSel(doc.file, { r: 0 }) : move(-1, 0)
      case "ArrowRight":
        e.preventDefault()
        return mod ? setSel(doc.file, { c: Math.max(0, nCols - 1) }) : move(0, 1)
      case "ArrowLeft":
        e.preventDefault()
        return mod ? setSel(doc.file, { c: 0 }) : move(0, -1)
      case "Home":
        e.preventDefault()
        return setSel(doc.file, mod ? { r: 0, c: 0 } : { c: 0 })
      case "End":
        e.preventDefault()
        return setSel(doc.file, mod ? { r: Math.max(0, nRows - 1), c: Math.max(0, nCols - 1) } : { c: Math.max(0, nCols - 1) })
      case "PageDown":
        e.preventDefault()
        return move(10, 0)
      case "PageUp":
        e.preventDefault()
        return move(-10, 0)
      case "Tab":
        e.preventDefault()
        if (e.shiftKey) return c > 0 ? move(0, -1) : r > 0 && setSel(doc.file, { r: r - 1, c: maxC })
        return c < maxC ? move(0, 1) : r < maxR && setSel(doc.file, { r: r + 1, c: 0 })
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
        return clearRange(doc.file)
    }
    if (!mod && e.key.length === 1 && e.key !== "?") {
      e.preventDefault()
      startEdit(e.key)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <button
          type="button"
          aria-label={`Block: ${block.name}. Switch block`}
          aria-haspopup="menu"
          className="flex min-w-0 items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect()
            openMenu(
              { preventDefault() {}, stopPropagation() {}, clientX: rect.left, clientY: rect.bottom + 4 } as unknown as React.MouseEvent,
              sheet.blocks.map((b, i) => ({
                label: `${b.name}  ·  ${b["@entity"] === "list" ? "list" : "table"}`,
                icon: i === blockIdx ? <Check className="size-3.5" /> : b["@entity"] === "list" ? <List className="size-3.5" /> : <Table2 className="size-3.5" />,
                run: () => setSel(doc.file, { block: i, r: 0, c: 0 }),
              })),
            )
          }}
        >
          {isList ? <List className="size-4 shrink-0 text-muted-foreground" /> : <Table2 className="size-4 shrink-0 text-muted-foreground" />}
          <h2 className="truncate text-base font-semibold">{block.name}</h2>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
        </button>
        <span className="text-muted-foreground">{isList ? `${nRows} ${nRows === 1 ? "item" : "items"}` : `${nRows} ${nRows === 1 ? "row" : "rows"}`}</span>
        <div className="flex-1" />
        {schemaFile ? (
          <Badge tone={issues.length ? "destructive" : "success"}>
            {issues.length ? <AlertCircle className="mr-1 size-3" /> : <CheckCircle2 className="mr-1 size-3" />}
            {schemaFile}
          </Badge>
        ) : (
          <Button variant="outline" onClick={() => void newSchemaFromData(doc.file)} title={`No schema found for “${data.name}”`}>
            <FileJson /> Generate schema from this data
          </Button>
        )}
        <Button onClick={() => jumpToProblem(1)} disabled={!issues.length}>
          <ChevronsDown /> Next problem <Kbd>F8</Kbd>
        </Button>
      </div>

      <ContextMenu menu={menu} onClose={closeMenu} />
      <div
        ref={gridRef}
        tabIndex={0}
        role="grid"
        aria-label={`${block.name} ${isList ? "items" : "data"}`}
        aria-rowcount={nRows + GHOST_ROWS}
        aria-colcount={allCols}
        className="flex min-h-0 flex-1 select-none flex-col outline-none"
        onKeyDown={onKeyDown}
        onCopy={(e) => {
          const q = selectedRect(doc.file)
          if (editing || !q) return
          e.preventDefault()
          e.clipboardData.setData("text/plain", toTsv(block, q.r1, q.c1, q.r2, q.c2))
        }}
        onCut={(e) => {
          const q = selectedRect(doc.file)
          if (editing || !q) return
          e.preventDefault()
          e.clipboardData.setData("text/plain", toTsv(block, q.r1, q.c1, q.r2, q.c2))
          clearRange(doc.file)
        }}
        onPaste={(e) => {
          if (editing) return
          e.preventDefault()
          void pasteCells(doc.file, e.clipboardData.getData("text/plain"))
        }}
      >
        <div ref={headRef} className="shrink-0 overflow-hidden border-b border-border bg-muted">
          <div className="grid" style={{ gridTemplateColumns: tmpl, minWidth: totalWidth }} role="row">
            <button
              type="button"
              tabIndex={-1}
              aria-label="Select all"
              title="Select the entire block (Ctrl+A)"
              className="border-r border-border bg-muted hover:bg-accent"
              onMouseDown={(e) => {
                e.preventDefault()
                if (editing) commit()
                setSel(doc.file, { mode: "cell", r: 0, c: 0, fr: Math.max(0, nRows - 1), fc: Math.max(0, nCols - 1) })
                gridRef.current?.focus({ preventScroll: true })
              }}
            >
              <span className="mx-auto block size-0 border-b-[10px] border-l-[10px] border-b-muted-foreground/60 border-l-transparent" />
            </button>
            {Array.from({ length: allCols }, (_, i) => cols[i]).map((col, i) => (
              <div
                key={i}
                role="columnheader"
                title={isList ? undefined : col ? "Double-click to rename" : "Type a name to add a column"}
                className={cn("group/head relative flex items-center justify-between gap-2 border-r border-border px-3 py-1.5 font-semibold", !col && "text-muted-foreground", col && i >= rect.c1 && i <= rect.c2 && multiOrSel && "bg-accent/60", mode === "col" && i >= rect.c1 && i <= rect.c2 && "bg-accent shadow-[inset_0_-2px_0_var(--ring)]")}
                onDoubleClick={() => !isList && setHeadEdit({ c: i, value: col?.name ?? "" })}
                onClick={() => !isList && !col && setHeadEdit({ c: i, value: "" })}
                onPointerDown={(e) => {
                  if (!col || headEdit || (isList && i > 1)) return
                  if (e.shiftKey) return void (e.button === 0 && (editing && commit(), selectLine("col", i, true)))
                  if (isList) return void (e.button === 0 && selectLine("col", i, false))
                  pressToMove("col", i, e)
                }}
                aria-selected={mode === "col" && i >= rect.c1 && i <= rect.c2}
                onContextMenu={(e) => (isList ? i < 2 : !!col) && selectColAndMenu(e, i)}
              >
                {headEdit?.c === i ? (
                  <input
                    autoFocus
                    aria-label={col ? `Rename column ${col.name}` : "New column name"}
                    placeholder="Column name"
                    className="absolute inset-0 w-full bg-background px-3 text-foreground outline-2 outline-ring"
                    value={headEdit.value}
                    onChange={(e) => setHeadEdit({ c: i, value: e.target.value })}
                    onBlur={() => commitHead()}
                    onKeyDown={(e) => {
                      e.stopPropagation()
                      if (e.key === "Enter") (e.preventDefault(), commitHead())
                      else if (e.key === "Escape") (e.preventDefault(), setHeadEdit(null), gridRef.current?.focus())
                    }}
                  />
                ) : (
                  <>
                    {!isList && col && (
                      <span
                        role="button"
                        aria-label={`Drag to move column ${col.name}`}
                        title="Drag to move the column"
                        className={cn("-ml-2 shrink-0 cursor-grab touch-none rounded p-0.5 text-muted-foreground opacity-40 hover:bg-background hover:text-foreground group-hover/head:opacity-90 active:cursor-grabbing", mode === "col" && i >= rect.c1 && i <= rect.c2 && "opacity-80")}
                        onPointerDown={(e) => startMove("col", i, e)}
                      >
                        <GripVertical className="size-3.5" />
                      </span>
                    )}
                    <span className="min-w-0 flex-1 truncate">{isList ? (i === 0 ? "Key" : "Value") : (col?.name ?? "")}</span>
                    {!isList && col && colSel === i ? (
                      <select
                        aria-label={`Type of column ${col.name}`}
                        title="Change the column type: converts the values and updates the schema"
                        className="h-5 rounded border border-input bg-background px-1 text-[11px] font-normal text-foreground"
                        value={col.type ?? inferred[i]?.type ?? "string"}
                        onClick={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                        onDoubleClick={(e) => e.stopPropagation()}
                        onChange={(e) => void changeColumnType(doc.file, sheetIdx, blockIdx, i, e.target.value as FieldType)}
                      >
                        {FIELD_TYPES.map((t) => (
                          <option key={t}>{t}</option>
                        ))}
                      </select>
                    ) : (
                      !isList && col && (col.type ?? inferred[i]?.type) && <Kbd>{col.type ?? inferred[i]?.type}</Kbd>
                    )}
                  </>
                )}
                {moveUi?.kind === "col" && moveUi.dest === i && <div className="pointer-events-none absolute inset-y-0 left-0 z-20 w-0.5 bg-ring" />}
                {moveUi?.kind === "col" && moveUi.dest === nCols && i === nCols - 1 && <div className="pointer-events-none absolute inset-y-0 right-0 z-20 w-0.5 bg-ring" />}
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label={`Resize column ${isList ? (i === 0 ? "Key" : "Value") : (col?.name ?? i + 1)}`}
                  title="Drag to resize · double-click to fit"
                  className="absolute -right-[3px] top-0 z-10 h-full w-1.5 cursor-col-resize touch-none hover:bg-primary/50"
                  onMouseDown={(e) => e.stopPropagation()}
                  onDoubleClick={() => setColWidth(i, fitWidth(i))}
                  onPointerDown={(e) => {
                    e.preventDefault()
                    const el = e.currentTarget
                    el.setPointerCapture(e.pointerId)
                    const startX = e.clientX
                    const startW = el.parentElement!.getBoundingClientRect().width
                    const move = (ev: PointerEvent) => setColWidth(i, Math.max(60, Math.min(2000, Math.round(startW + ev.clientX - startX))))
                    const up = () => {
                      el.removeEventListener("pointermove", move)
                      el.removeEventListener("pointerup", up)
                      el.removeEventListener("pointercancel", up)
                    }
                    el.addEventListener("pointermove", move)
                    el.addEventListener("pointerup", up)
                    el.addEventListener("pointercancel", up)
                  }}
                />
              </div>
            ))}
          </div>
        </div>
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto" onScroll={(e) => headRef.current && (headRef.current.scrollLeft = e.currentTarget.scrollLeft)}>
          {(
            <div style={{ height: virtualizer.getTotalSize(), position: "relative", minWidth: totalWidth }}>
              {virtualizer.getVirtualItems().map((vi) => {
                const ri = vi.index
                return (
                  <div
                    key={vi.key}
                    role="row"
                    aria-rowindex={ri + 1}
                    className="absolute left-0 top-0 grid w-full"
                    style={{ height: ROW_H, transform: `translateY(${vi.start}px)`, gridTemplateColumns: tmpl }}
                  >
                    {moveUi?.kind === "row" && moveUi.dest === ri && <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-0.5 bg-ring" />}
                    {moveUi?.kind === "row" && moveUi.dest === ri + 1 && ri === nRows - 1 && <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-0.5 bg-ring" />}
                    <div className={cn("group/gutter relative flex items-center justify-end border-b border-r border-border bg-muted font-mono text-xs text-muted-foreground hover:bg-accent", ri < nRows && ri >= rect.r1 && ri <= rect.r2 && multiOrSel && "bg-accent/60 text-foreground", mode === "row" && ri >= rect.r1 && ri <= rect.r2 && "bg-accent text-foreground shadow-[inset_-2px_0_0_var(--ring)]")}>
                      {ri < nRows && (
                        <span
                          role="button"
                          aria-label={`Drag to move ${word} ${ri + 1}`}
                          title={`Drag to move ${word}${mode === "row" && ri >= rect.r1 && ri <= rect.r2 && nSelRows > 1 ? "s" : ""}`}
                          className={cn("absolute left-0.5 top-1/2 z-10 -translate-y-1/2 cursor-grab touch-none rounded p-0.5 text-muted-foreground opacity-40 hover:bg-background hover:text-foreground group-hover/gutter:opacity-90 active:cursor-grabbing", mode === "row" && ri >= rect.r1 && ri <= rect.r2 && "opacity-80")}
                          onPointerDown={(e) => startMove("row", ri, e)}
                        >
                          <GripVertical className="size-3.5" />
                        </span>
                      )}
                      <button
                        tabIndex={-1}
                        className={cn("h-full flex-1 px-2 text-right", ri >= nRows ? "opacity-50" : "cursor-grab active:cursor-grabbing")}
                        title={ri < nRows ? "Click to select · drag to move the row · Shift+click to extend · right-click for more" : undefined}
                        onPointerDown={(e) => {
                          if (e.button !== 0) return
                          if (ri >= nRows) return (setSel(doc.file, { r: ri, c: 0 }), gridRef.current?.focus({ preventScroll: true }))
                          if (e.shiftKey) return void (editing && commit(), selectLine("row", ri, true))
                          pressToMove("row", ri, e)
                        }}
                        onContextMenu={(e) => (ri < nRows ? selectRowAndMenu(e, ri) : openMenu(e, ghostItems()))}
                        aria-label={`${isList ? "Item" : "Row"} ${ri + 1}`}
                      >
                        {ri + 1}
                      </button>
                    </div>
                    {Array.from({ length: allCols }, (_, ci) => ci).map((ci) => {
                      const ghost = isGhost(ri, ci)
                      const v = ghost ? undefined : cellValue(block, ri, ci)
                      const err = errs.get(`${ri}:${ci}`)
                      const selected = ri === r && ci === c && !multi
                      const inSel = multi && (inRect(ri, ci) || (mode === "col" && ci >= rect.c1 && ci <= rect.c2 && !(ci >= nCols)))
                      // An outline around the whole selected range, drawn with the cells on its edges.
                      const edge = inSel && inRect(ri, ci) ? [ri === rect.r1 && "inset 0 2px 0 0 var(--ring)", ri === rect.r2 && "inset 0 -2px 0 0 var(--ring)", ci === rect.c1 && "inset 2px 0 0 0 var(--ring)", ci === rect.c2 && "inset -2px 0 0 0 var(--ring)"].filter(Boolean).join(",") : ""
                      const isEditing = editing && editing.r === ri && editing.c === ci
                      return (
                        <div
                          key={ci}
                          role="gridcell"
                          aria-selected={selected}
                          aria-invalid={!!err}
                          title={err}
                          onMouseDown={(e) => {
                            if (editing) commit()
                            // A right-click inside the selection keeps it, so the menu acts on all of it.
                            if (e.button !== 0) return void (!inRect(ri, ci) && setSel(doc.file, { r: ri, c: ci }))
                            dragRef.current = "cell"
                            if (e.shiftKey) setSel(doc.file, { mode: "cell", fr: ri, fc: ci })
                            else setSel(doc.file, { r: ri, c: ci })
                          }}
                          onMouseEnter={() => dragRef.current === "cell" && setSel(doc.file, { mode: "cell", fr: ri, fc: ci })}
                          onContextMenu={(e) => cellMenu(e, ri, ci)}
                          onDoubleClick={() => {
                            setSel(doc.file, { r: ri, c: ci })
                            setEditing({ r: ri, c: ci, value: ghost ? "" : displayValue(v) })
                          }}
                          className={cn(
                            "relative flex items-center overflow-hidden whitespace-nowrap border-b border-r border-border px-3",
                            ghost && "bg-surface/50",
                            inSel && "bg-accent/40",
                            isList && ci === 0 && !ghost && "bg-surface font-mono text-xs font-medium",
                            err && "bg-destructive-soft text-destructive underline decoration-wavy decoration-1 underline-offset-4",
                            selected && "bg-accent shadow-[inset_0_0_0_2px_var(--ring)]",
                          )}
                          style={edge ? { boxShadow: edge } : undefined}
                        >
                          {isEditing ? (
                            <input
                              autoFocus
                              className="absolute inset-0 w-full bg-background px-3 font-mono text-xs text-foreground outline-2 outline-ring"
                              value={editing.value}
                              onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                              onBlur={() => commit()}
                              onKeyDown={(e) => {
                                e.stopPropagation()
                                if (e.key === "Enter") (e.preventDefault(), commit(() => move(e.shiftKey ? -1 : 1, 0)))
                                else if (e.key === "Tab") (e.preventDefault(), commit(() => move(0, e.shiftKey ? -1 : 1)))
                                else if (e.key === "Escape") (e.preventDefault(), setEditing(null), gridRef.current?.focus())
                              }}
                            />
                          ) : ghost ? null : v === null || v === undefined || v === "" ? (
                            <span className="italic text-muted-foreground">{v === "" ? "" : "null"}</span>
                          ) : (
                            <span className="truncate">{displayValue(v)}</span>
                          )}
                          {isList && ci === 1 && !isEditing && itemType(block, ri, bdef) && <Kbd className="ml-auto shrink-0">{itemType(block, ri, bdef)}</Kbd>}
                        </div>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
      <SheetTabs doc={doc} />
    </div>
  )
}
