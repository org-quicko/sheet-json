import { useEffect, useState } from "react"
import { ChevronLeft, ChevronRight, Copy, List, Pencil, Plus, Table2, Trash2 } from "lucide-react"
import { useStore, type Doc } from "#stores/workspace"
import { cn } from "#lib/utils"
import { ContextMenu, useContextMenu } from "#components/context-menu"
import { InlineRename } from "#components/inline-rename"
import { promptAddBlock, addDataSheet, dataSheetNameError, deleteDataSheet, duplicateDataSheet, renameDataSheet } from "../actions"

/** Sheets as tabs along the bottom of the canvas, like Excel or Google Sheets. */
export function SheetTabs({ doc }: { doc: Doc }) {
  const data = doc.data!
  const setSel = useStore((s) => s.setSel)
  const { menu, open, close } = useContextMenu()
  // The structure of a workbook that follows a schema is the schema's: sheets are not added, renamed, duplicated or deleted here.
  const fixed = !!doc.standalone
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
    { label: "New table…", icon: <Table2 className="size-3.5" />, run: () => (setSel(doc.file, { sheet: i, block: 0, r: 0, c: 0 }), promptAddBlock(doc.file, "table")) },
    { label: "New list…", icon: <List className="size-3.5" />, run: () => (setSel(doc.file, { sheet: i, block: 0, r: 0, c: 0 }), promptAddBlock(doc.file, "list")) },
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
      {!fixed && <button
        type="button"
        aria-label="Add sheet"
        title="Add sheet"
        className="flex w-9 shrink-0 items-center justify-center border-r border-border text-muted-foreground hover:bg-accent hover:text-foreground"
        onClick={() => addDataSheet(doc.file)}
      >
        <Plus className="size-4" />
      </button>}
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
          } else if (e.key === "F2" && !fixed) {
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
              title={fixed ? s.name : `${s.name} (double-click to rename)`}
              className={cn(
                "max-w-[220px] shrink-0 truncate border-r border-border px-4 py-2 outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                i === active ? "border-t-2 border-t-primary bg-background font-semibold text-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
              onClick={() => setSel(doc.file, { sheet: i, block: 0, r: 0, c: 0 })}
              onDoubleClick={() => !fixed && setRenaming(i)}
              onContextMenu={(e) => (setSel(doc.file, { sheet: i, block: 0, r: 0, c: 0 }), !fixed && open(e, items(i)))}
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
