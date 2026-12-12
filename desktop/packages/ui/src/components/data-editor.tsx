import { useEffect, useMemo, useRef, useState } from "react"
import { useVirtualizer } from "@tanstack/react-virtual"
import { AlertCircle, CheckCircle2, ChevronDown, ChevronsDown, Check, List, Plus, Table2, Trash2 } from "lucide-react"
import type { BlockData, BlockDef, CellIssue } from "@sheet-tools/core"
import { useStore, type Doc } from "../lib/store"
import { addRow, editCell, jumpToProblem, pasteCells, removeRows } from "../lib/actions"
import { blockDefOf, cellValue, displayValue, gridCols, issueMap, rowCount, toTsv, validateWithSchemas } from "../lib/grid"
import { cn, formatKeys } from "../lib/utils"
import { Badge, Button, Kbd, Select } from "./ui"
import { ContextMenu, useContextMenu } from "./context-menu"

const ROW_H = 30

/** Spreadsheet column label: 0 -> A, 25 -> Z, 26 -> AA. */
function colLetter(i: number): string {
  let n = i
  let out = ""
  do {
    out = String.fromCharCode(65 + (n % 26)) + out
    n = Math.floor(n / 26) - 1
  } while (n >= 0)
  return out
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
  const sheetIdx = Math.min(doc.sel.sheet, data.sheets.length - 1)
  const sheet = data.sheets[sheetIdx]
  const blockIdx = Math.min(doc.sel.block, (sheet?.blocks.length ?? 1) - 1)
  const block = sheet?.blocks[blockIdx]
  const def = useMemo(() => validateWithSchemas(data, schemas).def, [data, schemas])
  const bdef = block && sheet ? blockDefOf(def, sheet.name, block.name) : undefined
  const cols = useMemo(() => (block ? gridCols(block, bdef) : []), [block, bdef])
  const nRows = block ? rowCount(block) : 0
  const nCols = cols.length
  const isList = block?.["@entity"] === "list"
  const tmpl = isList ? "48px minmax(160px, 280px) minmax(200px, 1fr)" : `48px repeat(${nCols}, minmax(150px, 1fr))`
  const errs = useMemo(() => (sheet && block ? issueMap(issues, sheet.name, block.name) : new Map<string, string>()), [issues, sheet, block])

  const r = Math.min(doc.sel.r, Math.max(0, nRows - 1))
  const c = Math.min(doc.sel.c, Math.max(0, nCols - 1))

  type Edit = { r: number; c: number; value: string } | null
  const [editing, setEditingState] = useState<Edit>(null)
  const editRef = useRef<Edit>(null)
  const setEditing = (v: Edit) => {
    editRef.current = v
    setEditingState(v)
  }
  const { menu, open: openMenu, close: closeMenu } = useContextMenu()
  const gridRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const virtualizer = useVirtualizer({ count: nRows, getScrollElement: () => scrollRef.current, estimateSize: () => ROW_H, overscan: 12 })

  useEffect(() => {
    gridRef.current?.focus({ preventScroll: true })
  }, [focusTick, doc.file])
  useEffect(() => {
    setEditing(null)
  }, [doc.file, sheetIdx, blockIdx])
  useEffect(() => {
    if (nRows > 0) virtualizer.scrollToIndex(r, { align: "auto" })
  }, [r, nRows, virtualizer])

  if (!sheet || !block) return <div className="p-8 text-muted-foreground">This workbook has no blocks.</div>

  const move = (dr: number, dc: number) => setSel(doc.file, { r: Math.max(0, Math.min(nRows - 1, r + dr)), c: Math.max(0, Math.min(nCols - 1, c + dc)) })
  const startEdit = (initial?: string) => {
    if (nRows === 0) return
    setEditing({ r, c, value: initial ?? displayValue(cellValue(block, r, c)) })
  }
  const commit = (then?: () => void) => {
    const ed = editRef.current
    if (ed) {
      editRef.current = null
      if (ed.value !== displayValue(cellValue(block, ed.r, ed.c))) editCell(doc.file, ed.r, ed.c, ed.value)
      setEditingState(null)
    }
    then?.()
    gridRef.current?.focus({ preventScroll: true })
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (editing) return
    const mod = e.metaKey || e.ctrlKey
    if (e.altKey) return
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault()
        return mod ? setSel(doc.file, { r: nRows - 1 }) : move(1, 0)
      case "ArrowUp":
        e.preventDefault()
        return mod ? setSel(doc.file, { r: 0 }) : move(-1, 0)
      case "ArrowRight":
        e.preventDefault()
        return mod ? setSel(doc.file, { c: nCols - 1 }) : move(0, 1)
      case "ArrowLeft":
        e.preventDefault()
        return mod ? setSel(doc.file, { c: 0 }) : move(0, -1)
      case "Home":
        e.preventDefault()
        return setSel(doc.file, mod ? { r: 0, c: 0 } : { c: 0 })
      case "End":
        e.preventDefault()
        return setSel(doc.file, mod ? { r: nRows - 1, c: nCols - 1 } : { c: nCols - 1 })
      case "PageDown":
        e.preventDefault()
        return move(10, 0)
      case "PageUp":
        e.preventDefault()
        return move(-10, 0)
      case "Tab":
        e.preventDefault()
        if (e.shiftKey) return c > 0 ? move(0, -1) : r > 0 && setSel(doc.file, { r: r - 1, c: nCols - 1 })
        return c < nCols - 1 ? move(0, 1) : r < nRows - 1 && setSel(doc.file, { r: r + 1, c: 0 })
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
        return void (nRows && editCell(doc.file, r, c, ""))
    }
    if (!mod && e.key.length === 1 && e.key !== "?" && nRows > 0) {
      e.preventDefault()
      startEdit(e.key)
    }
  }

  const selRange = { r1: r, c1: c, r2: r, c2: c }
  const cellErr = errs.get(`${r}:${c}`)
  const colName = cols[c]?.name ?? ""

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        {data.sheets.length > 1 || sheet.blocks.length === 0 ? (
          <>
            <Select value={sheetIdx} onChange={(e) => setSel(doc.file, { sheet: Number(e.target.value), block: 0, r: 0, c: 0 })} aria-label="Sheet" className="w-auto">
              {data.sheets.map((s, i) => (
                <option key={i} value={i}>
                  {s.name}
                </option>
              ))}
            </Select>
            <span className="text-muted-foreground">›</span>
          </>
        ) : (
          <span className="text-muted-foreground" title="Sheet">{sheet.name} ›</span>
        )}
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
          <Badge>No schema found for “{data.name}”</Badge>
        )}
        <Button onClick={() => jumpToProblem(1)} disabled={!issues.length}>
          <ChevronsDown /> Next problem <Kbd>F8</Kbd>
        </Button>
        <Button onClick={() => removeRows(doc.file, r, r)} disabled={!nRows}>
          <Trash2 /> {isList ? "Delete item" : "Delete row"} <Kbd>{formatKeys("$mod+Shift+Backspace")}</Kbd>
        </Button>
        <Button variant="default" onClick={() => addRow(doc.file, true)}>
          <Plus /> {isList ? "Add item" : "Add row"} <Kbd className="border-primary-foreground/40 bg-transparent text-primary-foreground">{formatKeys("$mod+Enter")}</Kbd>
        </Button>
      </div>

      <ContextMenu menu={menu} onClose={closeMenu} />
      <div className="flex items-center gap-3 border-b border-border bg-surface px-3 py-1.5">
        <span className="w-32 shrink-0 font-mono text-xs text-muted-foreground">{nRows ? (isList ? `${colLetter(c)}${r + 2} · ${c === 0 ? "key" : "value"}` : `${colLetter(c)}${r + 2} · ${colName}`) : "—"}</span>
        <input
          aria-label="Cell value"
          className="h-7 flex-1 rounded-md border border-input bg-background px-2.5 font-mono text-xs"
          disabled={!nRows}
          value={editing ? editing.value : displayValue(cellValue(block, r, c))}
          onFocus={() => nRows && !editing && startEdit()}
          onChange={(e) => setEditing({ r, c, value: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.preventDefault(), commit(() => move(1, 0)))
            else if (e.key === "Escape") (e.preventDefault(), setEditing(null), gridRef.current?.focus())
          }}
          onBlur={() => editing && commit()}
        />
        {cellErr && <span className="shrink-0 text-destructive">{cellErr}</span>}
      </div>

      <div
        ref={gridRef}
        tabIndex={0}
        role="grid"
        aria-label={`${block.name} ${isList ? "items" : "data"}`}
        aria-rowcount={nRows}
        aria-colcount={nCols}
        className="flex min-h-0 flex-1 flex-col outline-none"
        onKeyDown={onKeyDown}
        onCopy={(e) => {
          if (editing || !nRows) return
          e.preventDefault()
          e.clipboardData.setData("text/plain", toTsv(block, selRange.r1, selRange.c1, selRange.r2, selRange.c2))
        }}
        onCut={(e) => {
          if (editing || !nRows) return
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
        <div className="grid shrink-0 border-b border-border bg-muted text-xs text-muted-foreground" style={{ gridTemplateColumns: tmpl }} role="row" aria-hidden>
          <div className="border-r border-border" />
          {cols.map((_, i) => (
            <div key={i} className={cn("flex items-center justify-center border-r border-border py-0.5 font-medium", i === c && nRows > 0 && "bg-accent text-foreground")}>
              {colLetter(i)}
            </div>
          ))}
        </div>
        <div className="grid shrink-0 border-b border-border bg-surface" style={{ gridTemplateColumns: tmpl }} role="row">
          <div className="flex items-center justify-end border-r border-border bg-muted px-2 font-mono text-xs text-muted-foreground">1</div>
          {cols.map((col, i) => (
            <div key={i} role="columnheader" className="flex items-center justify-between gap-2 border-r border-border px-3 py-1.5 font-semibold">
              <span className="truncate">{col.name}</span>
              {col.type && <Kbd>{col.type}</Kbd>}
            </div>
          ))}
        </div>
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto">
          {nRows === 0 ? (
            <div className="p-10 text-center text-muted-foreground">
              {isList ? "No items yet. Press " : "No rows yet. Press "}
              <Kbd>{formatKeys("$mod+Enter")}</Kbd> to add one{isList ? "." : ", or paste from a spreadsheet."}
            </div>
          ) : (
            <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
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
                      <button tabIndex={-1} className="h-full flex-1 px-2 text-right group-hover/gutter:invisible" onClick={() => setSel(doc.file, { r: ri })} aria-label={`${isList ? "Item" : "Row"} ${ri + 1}`}>
                        {ri + 2}
                      </button>
                      <button
                        tabIndex={-1}
                        aria-label={`Delete ${isList ? "item" : "row"} ${ri + 1}`}
                        title={`Delete ${isList ? "item" : "row"}`}
                        className="absolute inset-0 hidden items-center justify-center hover:text-destructive group-hover/gutter:flex"
                        onClick={() => removeRows(doc.file, ri, ri)}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                    {cols.map((_, ci) => {
                      const v = cellValue(block, ri, ci)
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
                            if (editing) commit()
                            setSel(doc.file, { r: ri, c: ci })
                          }}
                          onDoubleClick={() => {
                            setSel(doc.file, { r: ri, c: ci })
                            setEditing({ r: ri, c: ci, value: displayValue(v) })
                          }}
                          className={cn(
                            "relative flex items-center overflow-hidden whitespace-nowrap border-b border-r border-border px-3",
                            isList && ci === 0 && "bg-surface font-mono text-xs font-medium",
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
                          ) : v === null || v === undefined || v === "" ? (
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
    </div>
  )
}
