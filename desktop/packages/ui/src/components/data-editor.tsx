import { useEffect, useMemo, useRef, useState } from "react"
import { useVirtualizer } from "@tanstack/react-virtual"
import { AlertCircle, ArrowDownToLine, ArrowLeftToLine, ArrowRightToLine, ArrowUpToLine, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ChevronsDown, Check, ClipboardPaste, Copy, Eraser, FileJson, List, Pencil, Plus, Scissors, Table2, Trash2 } from "lucide-react"
import { FIELD_TYPES, inferWorkbookDef, type BlockData, type BlockDef, type CellIssue, type FieldType } from "@sheet-tools/core"
import { useStore, type Doc } from "../lib/store"
import { addDataSheet, clearColumn, clearRow, copyCell, dataSheetNameError, deleteDataSheet, duplicateColumn, duplicateDataSheet, duplicateRow, insertColumnAt, insertRowAt, removeColumn, renameDataSheet, editCell, editHeader, jumpToProblem, pasteCells, removeRows } from "../lib/actions"
import { blockDefOf, cellValue, displayValue, gridCols, issueMap, rowCount, toTsv, validateWithSchemas } from "../lib/grid"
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
  const [colSel, setColSel] = useState<number | null>(null)
  const [rowSel, setRowSel] = useState<number | null>(null)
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
    setColSel(null)
    setRowSel(null)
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
  const rowItems = (ri: number): MenuItem[] => [
    { label: `Insert ${word} above`, icon: <ArrowUpToLine />, run: () => insertRowAt(doc.file, ri) },
    { label: `Insert ${word} below`, icon: <ArrowDownToLine />, keys: "$mod+Enter", run: () => insertRowAt(doc.file, ri + 1) },
    { label: `Duplicate ${word}`, icon: <Copy />, run: () => duplicateRow(doc.file, ri) },
    "separator",
    { label: "Clear contents", icon: <Eraser />, run: () => clearRow(doc.file, ri) },
    { label: `Delete ${word}`, icon: <Trash2 />, keys: "$mod+Shift+Backspace", danger: true, run: () => (removeRows(doc.file, ri, ri), setRowSel(null)) },
  ]
  const colItems = (ci: number): MenuItem[] => {
    const col = cols[ci]!
    const current = col.type ?? inferred[ci]?.type ?? "string"
    return [
      { label: "Insert column left", icon: <ArrowLeftToLine />, run: () => insertColumnAt(doc.file, ci) },
      { label: "Insert column right", icon: <ArrowRightToLine />, run: () => insertColumnAt(doc.file, ci + 1) },
      { label: "Duplicate column", icon: <Copy />, run: () => duplicateColumn(doc.file, ci) },
      { label: "Rename…", icon: <Pencil />, keys: "F2", run: () => setHeadEdit({ c: ci, value: col.name }) },
      "separator",
      ...FIELD_TYPES.map((t): MenuItem => ({ label: `Type: ${t}`, icon: t === current ? <Check /> : <span className="size-3.5" />, run: () => void changeColumnType(doc.file, sheetIdx, blockIdx, ci, t) })),
      "separator",
      { label: "Clear contents", icon: <Eraser />, run: () => clearColumn(doc.file, ci) },
      { label: "Delete column", icon: <Trash2 />, danger: true, run: () => (removeColumn(doc.file, ci), setColSel(null)) },
    ]
  }
  const selectRowAndMenu = (e: React.MouseEvent, ri: number) => {
    setColSel(null)
    setRowSel(ri)
    setSel(doc.file, { r: ri })
    openMenu(e, rowItems(ri))
  }
  const selectColAndMenu = (e: React.MouseEvent, ci: number) => {
    setRowSel(null)
    setColSel(ci)
    setSel(doc.file, { c: ci })
    openMenu(e, colItems(ci))
  }
  const cellMenu = (e: React.MouseEvent, ri: number, ci: number) => {
    setRowSel(null)
    setColSel(null)
    setSel(doc.file, { r: ri, c: ci })
    if (ri >= nRows) return e.preventDefault()
    openMenu(e, [
      { label: "Cut", icon: <Scissors />, keys: "$mod+x", run: () => void copyCell(doc.file, true) },
      { label: "Copy", icon: <Copy />, keys: "$mod+c", run: () => void copyCell(doc.file) },
      { label: "Paste", icon: <ClipboardPaste />, keys: "$mod+v", run: () => void pasteCells(doc.file) },
      { label: "Clear contents", icon: <Eraser />, keys: "Delete", run: () => editCell(doc.file, ri, ci, "") },
      "separator",
      ...rowItems(ri),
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
    if (e.key === "F2" && colSel !== null && !isList) {
      e.preventDefault()
      return setHeadEdit({ c: colSel, value: cols[colSel]?.name ?? "" })
    }
    if ((colSel !== null || rowSel !== null) && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && e.key !== "Tab") (setColSel(null), setRowSel(null))
    const mod = e.metaKey || e.ctrlKey
    if (e.altKey) return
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
        return void (!isGhost(r, c) && editCell(doc.file, r, c, ""))
    }
    if (!mod && e.key.length === 1 && e.key !== "?") {
      e.preventDefault()
      startEdit(e.key)
    }
  }

  const selRange = { r1: r, c1: c, r2: r, c2: c }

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
        className="flex min-h-0 flex-1 flex-col outline-none"
        onKeyDown={onKeyDown}
        onCopy={(e) => {
          if (editing || isGhost(r, c)) return
          e.preventDefault()
          e.clipboardData.setData("text/plain", toTsv(block, selRange.r1, selRange.c1, selRange.r2, selRange.c2))
        }}
        onCut={(e) => {
          if (editing || isGhost(r, c)) return
          e.preventDefault()
          e.clipboardData.setData("text/plain", toTsv(block, r, c, r, c))
          editCell(doc.file, r, c, "")
        }}
        onPaste={(e) => {
          if (editing) return
          e.preventDefault()
          void pasteCells(doc.file, e.clipboardData.getData("text/plain"))
        }}
      >
        <div ref={headRef} className="shrink-0 overflow-hidden border-b border-border bg-muted">
          <div className="grid" style={{ gridTemplateColumns: tmpl, minWidth: totalWidth }} role="row">
            <div className="border-r border-border bg-muted" />
            {Array.from({ length: allCols }, (_, i) => cols[i]).map((col, i) => (
              <div
                key={i}
                role="columnheader"
                title={isList ? undefined : col ? "Double-click to rename" : "Type a name to add a column"}
                className={cn("relative flex items-center justify-between gap-2 border-r border-border px-3 py-1.5 font-semibold", !col && "text-muted-foreground", colSel === i && "bg-accent shadow-[inset_0_-2px_0_var(--ring)]")}
                onDoubleClick={() => !isList && setHeadEdit({ c: i, value: col?.name ?? "" })}
                onClick={() => {
                  if (isList) return
                  if (!col) return setHeadEdit({ c: i, value: "" })
                  setRowSel(null)
                  setColSel(i)
                  setSel(doc.file, { c: i })
                  gridRef.current?.focus({ preventScroll: true })
                }}
                aria-selected={colSel === i}
                onContextMenu={(e) => !isList && col && selectColAndMenu(e, i)}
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
                    <span className="truncate">{isList ? (i === 0 ? "Key" : "Value") : (col?.name ?? "")}</span>
                    {!isList && col && colSel === i ? (
                      <select
                        aria-label={`Type of column ${col.name}`}
                        title="Change the column type: converts the values and updates the schema"
                        className="h-5 rounded border border-input bg-background px-1 text-[11px] font-normal text-foreground"
                        value={col.type ?? inferred[i]?.type ?? "string"}
                        onClick={(e) => e.stopPropagation()}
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
                    <div className="group/gutter relative flex items-center justify-end border-b border-r border-border bg-muted font-mono text-xs text-muted-foreground hover:bg-accent">
                      <button
                        tabIndex={-1}
                        className={cn("h-full flex-1 px-2 text-right", ri >= nRows && "opacity-50", rowSel === ri && "bg-accent text-foreground")}
                        title={ri < nRows ? "Click to select the row · right-click for more" : undefined}
                        onClick={() => {
                          setColSel(null)
                          setRowSel(ri < nRows ? ri : null)
                          setSel(doc.file, { r: ri })
                          gridRef.current?.focus({ preventScroll: true })
                        }}
                        onContextMenu={(e) => ri < nRows && selectRowAndMenu(e, ri)}
                        aria-label={`${isList ? "Item" : "Row"} ${ri + 1}`}
                      >
                        {ri + 1}
                      </button>
                    </div>
                    {Array.from({ length: allCols }, (_, ci) => ci).map((ci) => {
                      const ghost = isGhost(ri, ci)
                      const v = ghost ? undefined : cellValue(block, ri, ci)
                      const err = errs.get(`${ri}:${ci}`)
                      const selected = ri === r && ci === c
                      const isEditing = editing && editing.r === ri && editing.c === ci
                      return (
                        <div
                          key={ci}
                          role="gridcell"
                          aria-selected={selected}
                          aria-invalid={!!err}
                          title={err}
                          onMouseDown={() => {
                            setColSel(null)
                            setRowSel(null)
                            if (editing) commit()
                            setSel(doc.file, { r: ri, c: ci })
                          }}
                          onContextMenu={(e) => cellMenu(e, ri, ci)}
                          onDoubleClick={() => {
                            setSel(doc.file, { r: ri, c: ci })
                            setEditing({ r: ri, c: ci, value: ghost ? "" : displayValue(v) })
                          }}
                          className={cn(
                            "relative flex items-center overflow-hidden whitespace-nowrap border-b border-r border-border px-3",
                            ghost && "bg-surface/50",
                            (colSel === ci || rowSel === ri) && !ghost && "bg-accent/40",
                            isList && ci === 0 && !ghost && "bg-surface font-mono text-xs font-medium",
                            err && "bg-destructive-soft text-destructive underline decoration-wavy decoration-1 underline-offset-4",
                            selected && "bg-accent shadow-[inset_0_0_0_2px_var(--ring)]",
                          )}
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
