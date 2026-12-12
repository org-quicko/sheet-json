import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, List, Pencil, Table2 } from "lucide-react"
import type { BlockDef, WorkbookDef } from "@sheet-tools/core"
import { useStore, type Doc } from "#stores/workspace"
import { cn } from "#lib/utils"
import { Button, Kbd } from "#components/ui"
import type { useCollapsed } from "../hooks/use-collapsed"

type Collapsed = ReturnType<typeof useCollapsed>

const fieldsOf = (b: BlockDef) => (b.kind === "table" ? b.columns : b.items)

/** Ids of every node that can be collapsed: sheets and blocks (the workbook itself stays open). */
export function outlineNodeIds(def: WorkbookDef): string[] {
  return def.sheets.flatMap((s) => [`s:${s.name}`, ...s.blocks.map((b) => `b:${s.name}/${b.name}`)])
}

/** Asks for a new workbook name and applies it to the data and its schema together (one undo step). */
function renameWorkbook(file: string, current: string) {
  const st = useStore.getState()
  st.askPrompt({
    title: "Rename workbook",
    label: "Workbook name",
    initial: current,
    confirmLabel: "Rename",
    onSubmit: (v) => {
      const name = v.trim()
      if (name && name !== current) st.mutateWorkbook(file, (w) => void (w.name = name), (d) => void (d.name = name))
    },
  })
}

/** Moves focus between the visible nodes of the outline, and opens or closes the focused one, like a tree in VS Code. */
function onTreeKey(e: React.KeyboardEvent<HTMLElement>, collapsed: Collapsed) {
  const nodes = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-node]")]
  const at = nodes.indexOf(document.activeElement as HTMLElement)
  if (at < 0) return
  const node = nodes[at]!
  const id = node.dataset.node!
  const expandable = node.getAttribute("aria-expanded") !== null
  const open = node.getAttribute("aria-expanded") === "true"
  const focus = (i: number) => nodes[Math.max(0, Math.min(nodes.length - 1, i))]?.focus()
  const handled = () => e.preventDefault()
  if (e.key === "ArrowDown") (handled(), focus(at + 1))
  else if (e.key === "ArrowUp") (handled(), focus(at - 1))
  else if (e.key === "Home") (handled(), focus(0))
  else if (e.key === "End") (handled(), focus(nodes.length - 1))
  else if (e.key === "ArrowRight" && expandable) (handled(), open ? focus(at + 1) : collapsed.toggle(id, true))
  else if (e.key === "ArrowLeft") {
    handled()
    if (expandable && open) collapsed.toggle(id, false)
    else {
      // go to the parent node: the nearest earlier node at a shallower level
      const level = Number(node.getAttribute("aria-level"))
      for (let i = at - 1; i >= 0; i--) if (Number(nodes[i]!.getAttribute("aria-level")) < level) return nodes[i]!.focus()
    }
  }
}

/** The structure of the schema as a tree: workbook, sheets, blocks and their fields. Clicking a block jumps to it in the editor. */
export function Outline({ doc, def, collapsed }: { doc: Doc; def: WorkbookDef; collapsed: Collapsed }) {
  const setSel = useStore((s) => s.setSel)
  const isOpen = (id: string) => !collapsed.collapsed.has(id)
  const ids = outlineNodeIds(def)
  const anyOpen = ids.some(isOpen)
  const chevron = (id: string) => (
    <button
      tabIndex={-1}
      aria-hidden
      className="grid size-4 place-items-center rounded text-muted-foreground hover:bg-muted"
      onClick={(e) => (e.stopPropagation(), collapsed.toggle(id))}
    >
      {isOpen(id) ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
    </button>
  )
  const row = "flex w-full items-center gap-1 rounded px-1 py-1 text-left outline-none hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="group/section flex items-center gap-1 border-b border-border py-1 pl-1 pr-1.5">
        <button
          className="flex min-w-0 flex-1 items-center gap-1 rounded text-left outline-none focus-visible:outline-2 focus-visible:outline-ring"
          aria-expanded={isOpen("wb")}
          title={isOpen("wb") ? "Collapse" : "Expand"}
          onClick={() => collapsed.toggle("wb")}
          onDoubleClick={() => renameWorkbook(doc.file, def.name)}
        >
          {isOpen("wb") ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0" />}
          <span className="truncate text-xs font-semibold">{def.name}</span>
        </button>
        <span className="flex opacity-0 transition-opacity group-focus-within/section:opacity-100 group-hover/section:opacity-100">
          <Button variant="ghost" size="icon" className="size-6" aria-label="Rename workbook" title="Rename workbook" onClick={() => renameWorkbook(doc.file, def.name)}>
            <Pencil />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-6"
            aria-label={anyOpen ? "Collapse all" : "Expand all"}
            title={anyOpen ? "Collapse all" : "Expand all"}
            onClick={() => (anyOpen ? collapsed.collapseAll(ids) : collapsed.expandAll())}
          >
            {anyOpen ? <ChevronsDownUp /> : <ChevronsUpDown />}
          </Button>
        </span>
      </div>
      {isOpen("wb") && (
      <div role="tree" aria-label="Schema outline" className="flex-1 overflow-auto p-2 text-[13px]" onKeyDown={(e) => onTreeKey(e, collapsed)}>
      {def.sheets.map((s, si) => {
        const sid = `s:${s.name}`
        return (
          <div key={s.name} role="group" className="ml-3 border-l border-border pl-1">
            <div
              role="treeitem"
              aria-level={2}
              aria-selected={false}
              aria-expanded={isOpen(sid)}
              data-node={sid}
              tabIndex={-1}
              className={cn(row, "text-muted-foreground")}
              onClick={() => collapsed.toggle(sid)}
            >
              {chevron(sid)}
              {s.name}
            </div>
            {isOpen(sid) &&
              s.blocks.map((b, bi) => {
                const bid = `b:${s.name}/${b.name}`
                const current = si === doc.sel.sheet && bi === doc.sel.block
                return (
                  <div key={b.name} role="group" className="ml-3">
                    <div
                      role="treeitem"
                      aria-level={3}
                      aria-selected={current}
                      aria-expanded={isOpen(bid)}
                      data-node={bid}
                      tabIndex={-1}
                      className={cn(row, current && "bg-muted font-medium")}
                      onClick={() => (setSel(doc.file, { sheet: si, block: bi, r: 0, c: 0 }), useStore.getState().requestFocus())}
                      onKeyDown={(e) => e.key === "Enter" && (setSel(doc.file, { sheet: si, block: bi, r: 0, c: 0 }), useStore.getState().requestFocus())}
                    >
                      {chevron(bid)}
                      {b.kind === "table" ? <Table2 className="size-3.5 text-muted-foreground" /> : <List className="size-3.5 text-muted-foreground" />}
                      <span className="truncate">{b.name}</span>
                    </div>
                    {isOpen(bid) && (
                      <ul role="group" className="ml-8 border-l border-border pl-2">
                        {fieldsOf(b).map((f) => (
                          <li key={f.name} role="treeitem" aria-level={4} aria-selected={false} className="flex items-center gap-2 py-0.5 text-xs">
                            <span className="truncate font-mono">{f.name}</span>
                            <Kbd>{f.type}</Kbd>
                            {b.kind === "table" && f.required && <span className="text-destructive" title="Required">*</span>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )
              })}
            {isOpen(sid) && s.blocks.length === 0 && <p className="px-3 py-1 text-xs text-muted-foreground">No tables or lists yet</p>}
          </div>
        )
      })}
      <p className="px-2 pt-3 text-xs text-muted-foreground">Double-click a column header (or a list key) to define its type and rules.</p>
      </div>
      )}
    </div>
  )
}
