import { useEffect, useMemo, useRef, useState } from "react"
import { useVirtualizer } from "@tanstack/react-virtual"
import { AlertCircle, CheckCircle2, Plus, ChevronDown, ChevronsDown, ClipboardPaste, Copy, Eraser, List, Scissors, Table2 } from "lucide-react"
import { FIELD_TYPES, inferWorkbookDef, type CellIssue, type FieldType } from "@sheet-tools/core"
import { useStore, type Doc } from "#stores/workspace"
import { useModeler } from "#stores/modeler"
import { blockDefOf, issueMap, rulesOf } from "#lib/workbook"
import { jumpToProblem } from "#lib/problems"
import { cn } from "#lib/utils"
import { Badge, Button, Kbd } from "#components/ui"
import { BlockTitle } from "#components/block-title"
import { ContextMenu, useContextMenu, type MenuItem } from "#components/context-menu"
import { clearRange, copyCell, editCell, editHeader, pasteCells, promptAddBlock, selectedRect } from "../actions"
import { changeColumnType, populateListKeys } from "../api/schema-sync"
import { useColumnWidths } from "../hooks/use-column-widths"
import { useLineMove } from "../hooks/use-line-move"
import { fitWidth } from "../utils/fit-width"
import { handleGridKey } from "../utils/keyboard"
import { GHOST_COLS, GHOST_ROWS, ROW_H } from "../utils/layout"
import { selRect, toTsv } from "../utils/selection"
import { cellValue, displayValue, gridCols, itemType, rowCount } from "../utils/values"
import { blockMenuItems, columnMenuItems, newBlockItems, rowMenuItems, type GridMenuContext } from "./grid-menu-items"
import { FieldDialog } from "./field-dialog"
import type { FieldTarget } from "../api/field-edit"
import { SheetTabs } from "./sheet-tabs"


export function DataEditor({ doc, issues }: { doc: Doc; issues: CellIssue[] }) {
  const data = doc.data!
  const setSel = useStore((s) => s.setSel)
  const focusTick = useStore((s) => s.focusTick)
  const sheetIdx = Math.min(doc.sel.sheet, data.sheets.length - 1)
  const sheet = data.sheets[sheetIdx]
  const blockIdx = Math.min(doc.sel.block, (sheet?.blocks.length ?? 1) - 1)
  const block = sheet?.blocks[blockIdx]
  const bdef = block && sheet ? blockDefOf(rulesOf(doc), sheet.name, block.name) : undefined
  const cols = useMemo(() => (block ? gridCols(block, bdef) : []), [block, bdef])
  // Without a schema the header shows the type inferred from the values.
  const inferred = useMemo(() => {
    if (!block || !sheet || block["@entity"] !== "table" || bdef) return []
    const bd = inferWorkbookDef({ ...data, sheets: [{ ...sheet, blocks: [block] }] }).sheets[0]?.blocks[0]
    return bd?.kind === "table" ? bd.columns : []
  }, [block, sheet, data, bdef])
  const nRows = block ? rowCount(block) : 0
  const nCols = cols.length
  // A workbook that follows a schema has the schema's columns: none are added, renamed, moved, retyped or deleted here, only rows are.
  const fixed = !!doc.standalone
  const ghostCols = block?.["@entity"] === "list" || fixed ? 0 : GHOST_COLS
  const allCols = nCols + ghostCols
  const maxR = nRows + GHOST_ROWS - 1
  const maxC = allCols - 1
  const isList = block?.["@entity"] === "list"
  // A list opens pre-filled with the schema's keys (empty values), so there is only the values left to fill in.
  // A workbook that is only checked against a schema keeps the keys it has.
  const listSig = !doc.checkedBy && bdef?.kind === "list" ? bdef.items.map((i) => i.name).join("\u0000") : ""
  useEffect(() => {
    if (isList && listSig) populateListKeys(doc.file, doc.sel.sheet, doc.sel.block)
  }, [isList, listSig, doc.file, doc.sel.sheet, doc.sel.block, block])
  const colKey = `sheet-tools:cols:${doc.file}:${sheet?.name}:${block?.name}`
  const { template: tmpl, totalWidth, setColWidth } = useColumnWidths(colKey, allCols, isList)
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
  const inRect = (ri: number, ci: number) => ri >= rect.r1 && ri <= rect.r2 && ci >= rect.c1 && ci <= rect.c2
  const multiOrSel = multi
  const colSel = mode === "col" && rect.c1 === rect.c2 ? rect.c1 : null
  const dragRef = useRef<"cell" | "row" | "col" | null>(null)
  useEffect(() => {
    const up = () => (dragRef.current = null)
    window.addEventListener("mouseup", up)
    return () => window.removeEventListener("mouseup", up)
  }, [])
  const [fieldTarget, setFieldTarget] = useState<FieldTarget | null>(null)
  const [headEdit, setHeadEdit] = useState<{ c: number; value: string } | null>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const virtualizer = useVirtualizer({ count: nRows + GHOST_ROWS, getScrollElement: () => scrollRef.current, estimateSize: () => ROW_H, overscan: 12 })

  const { moveUi, pressToMove } = useLineMove({ file: doc.file, mode, rect, nRows, nCols, maxR, gridRef, scrollRef, headRef, commitEdit: () => editRef.current && commit() })

  useEffect(() => {
    gridRef.current?.focus({ preventScroll: true })
  }, [focusTick, doc.file])
  useEffect(() => {
    setEditing(null)
    setHeadEdit(null)
    setFieldTarget(null)
  }, [doc.file, sheetIdx, blockIdx])
  useEffect(() => {
    virtualizer.scrollToIndex(r, { align: "auto" })
  }, [r, nRows, virtualizer])

  if (!sheet || !block)
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-muted-foreground">
          <p>{sheet ? `Sheet “${sheet.name}” has no tables or lists yet.` : (doc.standalone ? "This workbook has no sheets." : "This workbook has no sheets. Use + below to add one.")}</p>
          {sheet && !doc.standalone && (
            <div className="flex gap-2">
              <Button variant="default" onClick={() => promptAddBlock(doc.file, "table")}>
                <Table2 /> Add table
              </Button>
              <Button onClick={() => promptAddBlock(doc.file, "list")}>
                <List /> Add list
              </Button>
            </div>
          )}
        </div>
        {!doc.standalone && <SheetTabs doc={doc} />}
      </div>
    )

  const commitHead = () => {
    const h = headEdit
    setHeadEdit(null)
    if (h && h.value.trim() && h.value.trim() !== cols[h.c]?.name) editHeader(doc.file, h.c, h.value)
    gridRef.current?.focus({ preventScroll: true })
  }
  /** Opens the field dialog for a column (tables) or the key of an item (lists). */
  const editField = (index: number) => {
    const name = isList ? Object.keys(block.items[index] ?? {})[0] : cols[index]?.name
    if (!name) return
    if (fixed) return
    setFieldTarget({ sheet: sheetIdx, block: blockIdx, name })
  }
  const menuCtx: GridMenuContext = { file: doc.file, isList, nRows, nCols, maxR, cols, inferred, sheetIdx, blockIdx, editField, fixed }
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
    openMenu(e, rowMenuItems(keep ? rect : { r1: ri, r2: ri, c1: 0, c2: Math.max(0, nCols - 1) }, menuCtx))
  }
  const selectColAndMenu = (e: React.MouseEvent, ci: number) => {
    const keep = mode === "col" && ci >= rect.c1 && ci <= rect.c2
    if (!keep) selectLine("col", ci, false)
    openMenu(e, columnMenuItems(keep ? rect : { r1: 0, r2: Math.max(0, nRows - 1), c1: ci, c2: ci }, menuCtx))
  }
  const cellMenu = (e: React.MouseEvent, ri: number, ci: number) => {
    const inside = inRect(ri, ci)
    if (!inside) setSel(doc.file, { r: ri, c: ci })
    if (ri >= nRows) {
      // An empty row below the data is a row like any other: it becomes real when you act on it.
      const q = { r1: ri, r2: ri, c1: 0, c2: Math.max(0, nCols - 1) }
      return openMenu(e, [{ label: "Paste", icon: <ClipboardPaste />, keys: "$mod+v", run: () => void pasteCells(doc.file) }, "separator", ...rowMenuItems(q, menuCtx)])
    }
    const q = inside ? rect : { r1: ri, r2: ri, c1: ci, c2: ci }
    const single = !inside || !multi
    const m = inside ? mode : "cell"
    openMenu(e, [
      { label: "Cut", icon: <Scissors />, keys: "$mod+x", run: () => void copyCell(doc.file, true) },
      { label: "Copy", icon: <Copy />, keys: "$mod+c", run: () => void copyCell(doc.file) },
      { label: "Paste", icon: <ClipboardPaste />, keys: "$mod+v", run: () => void pasteCells(doc.file) },
      ...(single || m !== "cell" ? [] : [{ label: "Clear contents", icon: <Eraser />, keys: "Delete", run: () => clearRange(doc.file) } as MenuItem]),
      // On a selected row (or column) the menu carries that row's (column's) commands too, wherever in it you click.
      ...(single || m === "row" ? (["separator", ...rowMenuItems(single ? { ...q, c1: 0, c2: Math.max(0, nCols - 1) } : q, menuCtx)] as MenuItem[]) : []),
      ...(m === "col" && !isList && cols[ci] ? (["separator", ...columnMenuItems(q, menuCtx)] as MenuItem[]) : []),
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


  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        {doc.standalone ? (
          // Sheets and blocks are navigated from the Explorer.
          <BlockTitle name={block.name} kind={isList ? "list" : "table"} />
        ) : (
        <button
          type="button"
          aria-label={`Block: ${block.name}. Switch block`}
          aria-haspopup="menu"
          className="flex min-w-0 items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect()
            openMenu(
              { preventDefault() {}, stopPropagation() {}, clientX: rect.left, clientY: rect.bottom + 4 } as unknown as React.MouseEvent,
              blockMenuItems(doc.file, sheet, blockIdx, !!doc.standalone),
            )
          }}
        >
          {isList ? <List className="size-4 shrink-0 text-muted-foreground" /> : <Table2 className="size-4 shrink-0 text-muted-foreground" />}
          <h2 className="truncate text-base font-semibold">{block.name}</h2>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
        </button>
        )}
        {!doc.standalone && (
          <Button variant="ghost" size="icon" className="size-7" aria-label="Add table or list" title="Add a table or list" onClick={(e) => openMenu(e, newBlockItems(doc.file))}>
            <Plus />
          </Button>
        )}
        {doc.standalone && <Badge>{isList ? "list" : "table"}</Badge>}
        <span className="text-muted-foreground">{isList ? `${nRows} ${nRows === 1 ? "item" : "items"}` : `${nRows} ${nRows === 1 ? "row" : "rows"}`}</span>
        <div className="flex-1" />
        {(!doc.standalone || doc.checkedBy) && (
          <>
            <Badge tone={issues.length ? "destructive" : "success"}>
              {issues.length ? <AlertCircle className="mr-1 size-3" /> : <CheckCircle2 className="mr-1 size-3" />}
              {issues.length ? `${issues.length} ${issues.length === 1 ? "problem" : "problems"}` : doc.checkedBy ? "Matches the schema" : "Matches its schema"}
            </Badge>
            <Button onClick={() => jumpToProblem(1)} disabled={!issues.length}>
              <ChevronsDown /> Next problem <Kbd>F8</Kbd>
            </Button>
            {doc.checkedBy && (
              <Button variant="ghost" title={`Stop checking this workbook against ${doc.checkedBy.name}. No file is deleted.`} onClick={() => useModeler.getState().stopCheck()}>
                Remove schema
              </Button>
            )}
          </>
        )}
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
        onKeyDown={(e) => !editing && handleGridKey(e, { file: doc.file, editing: !!editing, isList, cols, colSel, mode, multi, r, c, nRows, nCols, maxR, maxC, sel: doc.sel, move, startEdit, editField, scrollToRow: (row) => virtualizer.scrollToIndex(row, { align: "auto" }) })}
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
                title={isList ? undefined : col ? (mode === "col" && i >= rect.c1 && i <= rect.c2 ? "Drag to move the column · double-click to edit the field" : "Click to select the column · double-click to edit the field") : "Type a name to add a column"}
                className={cn("relative flex items-center justify-between gap-2 border-r border-border px-3 py-1.5 font-semibold", !col && "text-muted-foreground", col && i >= rect.c1 && i <= rect.c2 && multiOrSel && "bg-accent/60", mode === "col" && i >= rect.c1 && i <= rect.c2 && "cursor-grab bg-ring text-white active:cursor-grabbing")}
                onDoubleClick={() => !isList && !fixed && col && editField(i)}
                onClick={() => !isList && !fixed && !col && setHeadEdit({ c: i, value: "" })}
                onPointerDown={(e) => {
                  if (!col || headEdit || (isList && i > 1)) return
                  if (e.shiftKey) return void (e.button === 0 && (editing && commit(), selectLine("col", i, true)))
                  if (isList) return void (e.button === 0 && selectLine("col", i, false))
                  if (fixed) return void (e.button === 0 && selectLine("col", i, false))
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
                    <span className="min-w-0 flex-1 truncate">{isList ? (i === 0 ? "Key" : "Value") : (col?.name ?? "")}</span>
                    {!isList && !fixed && col && colSel === i ? (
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
                      !isList && col && (col.type ?? inferred[i]?.type) && (
                        <span title={doc.checkedBy && col.type ? `Type from ${doc.checkedBy.name}` : undefined}>
                          <Kbd>{col.type ?? inferred[i]?.type}</Kbd>
                        </span>
                      )
                    )}
                  </>
                )}
                {moveUi?.kind === "col" && moveUi.dest === i && <div className="pointer-events-none absolute inset-y-0 -left-0.5 z-20 w-1 bg-foreground" />}
                {moveUi?.kind === "col" && moveUi.dest === nCols && i === nCols - 1 && <div className="pointer-events-none absolute inset-y-0 -right-0.5 z-20 w-1 bg-foreground" />}
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label={`Resize column ${isList ? (i === 0 ? "Key" : "Value") : (col?.name ?? i + 1)}`}
                  title="Drag to resize · double-click to fit"
                  className="absolute -right-[3px] top-0 z-10 h-full w-1.5 cursor-col-resize touch-none hover:bg-primary/50"
                  onMouseDown={(e) => e.stopPropagation()}
                  onDoubleClick={() => setColWidth(i, fitWidth(block, cols, i, nRows, isList))}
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
                    {moveUi?.kind === "row" && moveUi.dest === ri && <div className="pointer-events-none absolute inset-x-0 -top-0.5 z-20 h-1 bg-foreground" />}
                    {moveUi?.kind === "row" && moveUi.dest === ri + 1 && ri === maxR && <div className="pointer-events-none absolute inset-x-0 -bottom-0.5 z-20 h-1 bg-foreground" />}
                    <div className={cn("group/gutter relative flex items-center justify-end border-b border-r border-border bg-muted font-mono text-xs text-muted-foreground hover:bg-accent", ri >= rect.r1 && ri <= rect.r2 && multiOrSel && "bg-accent/60 text-foreground", mode === "row" && ri >= rect.r1 && ri <= rect.r2 && "bg-ring font-bold text-white hover:bg-ring")}>
                      <button
                        tabIndex={-1}
                        className={cn("h-full flex-1 px-2 text-right", mode === "row" && ri >= rect.r1 && ri <= rect.r2 && "cursor-grab active:cursor-grabbing")}
                        title={mode === "row" && ri >= rect.r1 && ri <= rect.r2 ? "Drag to move · right-click for more" : "Click to select the row · Shift+click to extend · right-click for more"}
                        onPointerDown={(e) => {
                          if (e.button !== 0) return
                          if (e.shiftKey) return void (editing && commit(), selectLine("row", ri, true))
                          pressToMove("row", ri, e)
                        }}
                        onContextMenu={(e) => selectRowAndMenu(e, ri)}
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
                            if (isList && ci === 0 && !ghost) return editField(ri)
                            setSel(doc.file, { r: ri, c: ci })
                            setEditing({ r: ri, c: ci, value: ghost ? "" : displayValue(v) })
                          }}
                          className={cn(
                            "relative flex items-center overflow-hidden whitespace-nowrap border-b border-r border-border px-3",
                            ghost && "bg-surface/50",
                            inSel && "bg-accent/40",
                            isList && ci === 0 && !ghost && "bg-surface font-mono text-xs font-medium",
                            selected && "bg-accent shadow-[inset_0_0_0_2px_var(--ring)]",
                          )}
                          style={edge ? { boxShadow: edge } : undefined}
                        >
                          {/* A problem is a small mark in the corner, so the data stays easy to read. The reason is the cell's title. */}
                          {err && <span aria-hidden className="absolute right-0 top-0 border-l-[7px] border-t-[7px] border-l-transparent border-t-destructive/80" />}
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
      <FieldDialog file={doc.file} target={fieldTarget} noun={isList ? "key" : "column"} onClose={() => setFieldTarget(null)} />
      {!doc.standalone && <SheetTabs doc={doc} />}
    </div>
  )
}
