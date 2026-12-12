import { ResizeHandle, usePanelWidth } from "#components/resizable"
import { useMemo, useRef, useState } from "react"
import { ChevronDown, ChevronRight, Copy, FolderPlus, Grid2x2Plus, List, ListPlus, Pencil, Table2, Trash2, BookOpen } from "lucide-react"
import { useStore, type Doc } from "#stores/workspace"
import { addBlock, addSheet, deleteBlock, deleteSheet, duplicateBlock, duplicateSheet, renameBlock, renameSheet, renameWorkbook, schemaNameError } from "../actions"
import { cn, formatKeys } from "#lib/utils"
import { ContextMenu, useContextMenu, type MenuItem } from "#components/context-menu"
import { InlineRename } from "#components/inline-rename"

type Node = { key: string; kind: "workbook" | "sheet" | "block"; si: number; bi: number }
const wKey = "w"
const sKey = (si: number) => `s:${si}`
const bKey = (si: number, bi: number) => `b:${si}:${bi}`

/**
 * The schema's workbook, sheets and blocks as an explorer tree: icon buttons in the header for
 * new sheet / table / list, rename in place (F2 or double-click), and a right-click menu.
 */
export function SchemaOutline({ doc }: { doc: Doc }) {
  const def = doc.def!
  const file = doc.file
  const setSel = useStore((s) => s.setSel)
  const toast = useStore((s) => s.toast)
  const { menu, open, close } = useContextMenu()
  const treeRef = useRef<HTMLDivElement>(null)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [cursor, setCursor] = useState<string | null>(null) // workbook or sheet row; blocks follow doc.sel
  const [renaming, setRenaming] = useState<string | null>(null)

  const nodes = useMemo(() => {
    const out: Node[] = [{ key: wKey, kind: "workbook", si: -1, bi: -1 }]
    def.sheets.forEach((s, si) => {
      out.push({ key: sKey(si), kind: "sheet", si, bi: -1 })
      if (!collapsed.has(s.name)) s.blocks.forEach((_, bi) => out.push({ key: bKey(si, bi), kind: "block", si, bi }))
    })
    return out
  }, [def, collapsed])

  const selKey = bKey(doc.sel.sheet, doc.sel.block)
  const activeKey = cursor && nodes.some((n) => n.key === cursor) ? cursor : nodes.some((n) => n.key === selKey) ? selKey : wKey
  const active = nodes.find((n) => n.key === activeKey)!
  const targetSheet = active.kind === "workbook" ? Math.min(doc.sel.sheet, def.sheets.length - 1) : active.si

  const focusTree = () => treeRef.current?.focus({ preventScroll: true })
  const select = (n: Node) => {
    if (n.kind === "block") {
      setCursor(null)
      setSel(file, { sheet: n.si, block: n.bi, field: 0 })
    } else if (n.kind === "sheet") {
      setCursor(n.key)
      setSel(file, { sheet: n.si, block: 0, field: 0 })
    } else setCursor(wKey)
  }
  const setOpen = (name: string, openIt: boolean) =>
    setCollapsed((c) => {
      const next = new Set(c)
      openIt ? next.delete(name) : next.add(name)
      return next
    })

  /* ---- actions that end in a rename box, like New File in the explorer ---- */
  const newSheet = (after?: number) => {
    const i = addSheet(file, after)
    if (i < 0) return
    setCursor(sKey(i))
    setRenaming(sKey(i))
  }
  const newBlock = (kind: "table" | "list", si = targetSheet) => {
    const at = addBlock(file, kind, si)
    if (!at) return
    setOpen(def.sheets[si]!.name, true)
    setCursor(null)
    setRenaming(bKey(at.sheet, at.block))
  }
  const removeSheet = (si: number) => {
    if (def.sheets.length < 2) return toast("A workbook needs at least one sheet", "error")
    const name = def.sheets[si]!.name
    deleteSheet(file, si)
    setCursor(null)
    toast(`Deleted sheet ${name} · ${formatKeys("$mod+z")} to undo`)
  }
  const removeBlock = (si: number, bi: number) => {
    const name = def.sheets[si]!.blocks[bi]!.name
    deleteBlock(file, si, bi)
    setCursor(null)
    toast(`Deleted ${name} · ${formatKeys("$mod+z")} to undo`)
  }

  const menuFor = (n: Node): MenuItem[] => {
    const add: MenuItem[] = [
      { label: "New table", icon: <Grid2x2Plus />, run: () => newBlock("table", n.kind === "sheet" || n.kind === "block" ? n.si : targetSheet) },
      { label: "New list", icon: <ListPlus />, run: () => newBlock("list", n.kind === "sheet" || n.kind === "block" ? n.si : targetSheet) },
    ]
    if (n.kind === "workbook") return [{ label: "New sheet", icon: <FolderPlus />, run: () => newSheet() }, ...add, "separator", { label: "Rename workbook", icon: <Pencil />, keys: "F2", run: () => setRenaming(wKey) }]
    if (n.kind === "sheet")
      return [
        ...add,
        { label: "New sheet", icon: <FolderPlus />, run: () => newSheet(n.si) },
        "separator",
        { label: "Rename", icon: <Pencil />, keys: "F2", run: () => setRenaming(n.key) },
        { label: "Duplicate", icon: <Copy />, run: () => (setCursor(sKey(duplicateSheet(file, n.si))), void 0) },
        "separator",
        { label: "Delete", icon: <Trash2 />, keys: "Delete", danger: true, disabled: def.sheets.length < 2, run: () => removeSheet(n.si) },
      ]
    return [
      { label: "Rename", icon: <Pencil />, keys: "F2", run: () => setRenaming(n.key) },
      { label: "Duplicate", icon: <Copy />, run: () => (setCursor(null), void duplicateBlock(file, n.si, n.bi)) },
      "separator",
      { label: "Delete", icon: <Trash2 />, keys: "Delete", danger: true, run: () => removeBlock(n.si, n.bi) },
    ]
  }

  const startRename = (n: Node) => setRenaming(n.key)

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (renaming || e.altKey) return
    const mod = e.metaKey || e.ctrlKey
    const i = nodes.findIndex((n) => n.key === activeKey)
    const go = (n: Node | undefined) => n && select(n)
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault()
        return go(nodes[Math.min(nodes.length - 1, i + 1)])
      case "ArrowUp":
        e.preventDefault()
        return go(nodes[Math.max(0, i - 1)])
      case "Home":
        e.preventDefault()
        return go(nodes[0])
      case "End":
        e.preventDefault()
        return go(nodes[nodes.length - 1])
      case "ArrowRight":
        if (active.kind === "sheet") (e.preventDefault(), setOpen(def.sheets[active.si]!.name, true))
        return
      case "ArrowLeft":
        e.preventDefault()
        if (active.kind === "sheet") setOpen(def.sheets[active.si]!.name, false)
        else if (active.kind === "block") go(nodes.find((n) => n.key === sKey(active.si)))
        return
      case "F2":
        e.preventDefault()
        return startRename(active)
      case "Enter":
        e.preventDefault()
        if (active.kind === "block") document.querySelector<HTMLElement>('[aria-label="Fields"] [aria-selected="true"]')?.focus()
        else if (active.kind === "sheet") setOpen(def.sheets[active.si]!.name, collapsed.has(def.sheets[active.si]!.name))
        else startRename(active)
        return
      case "Delete":
      case "Backspace":
        if (e.key === "Backspace" && !mod) return
        e.preventDefault()
        if (active.kind === "sheet") removeSheet(active.si)
        else if (active.kind === "block") removeBlock(active.si, active.bi)
        return
      case "ContextMenu": {
        e.preventDefault()
        const r = treeRef.current?.querySelector(`[data-key="${activeKey}"]`)?.getBoundingClientRect()
        if (r) open({ preventDefault() {}, stopPropagation() {}, clientX: r.left + 24, clientY: r.bottom } as unknown as React.MouseEvent, menuFor(active))
        return
      }
    }
    if (e.key === "F10" && e.shiftKey) {
      e.preventDefault()
      const r = treeRef.current?.querySelector(`[data-key="${activeKey}"]`)?.getBoundingClientRect()
      if (r) open({ preventDefault() {}, stopPropagation() {}, clientX: r.left + 24, clientY: r.bottom } as unknown as React.MouseEvent, menuFor(active))
    }
  }

  const finishRename = () => {
    setRenaming(null)
    focusTree()
  }

  const rowProps = (n: Node) => ({
    "data-key": n.key,
    role: "treeitem" as const,
    "aria-selected": n.key === activeKey,
    onMouseDown: () => select(n),
    onContextMenu: (e: React.MouseEvent) => {
      select(n)
      open(e, menuFor(n))
    },
    onDoubleClick: () => startRename(n),
  })

  const hdrBtn = "flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring [&_svg]:size-3.5"

  const panel = usePanelWidth("outline", 224, 160, 480)
  return (
    <aside className="group/outline relative flex shrink-0 flex-col border-r border-border bg-surface" style={{ width: panel.width }} aria-label="Schema outline">
      <ResizeHandle panel={panel} edge="right" label="Resize schema outline" />
      {/* Header: workbook name with New sheet / table / list, like New File / New Folder */}
      <div
        {...rowProps({ key: wKey, kind: "workbook", si: -1, bi: -1 })}
        className={cn("flex h-8 items-center gap-1 border-b border-border pl-3 pr-1.5", activeKey === wKey && "bg-muted")}
      >
        <BookOpen className="size-3.5 shrink-0 text-muted-foreground" />
        {renaming === wKey ? (
          <InlineRename
            aria-label="Workbook name"
            value={def.name}
            validate={(n) => schemaNameError(def, "workbook", n)}
            onCommit={(n) => (renameWorkbook(file, n), finishRename())}
            onCancel={finishRename}
          />
        ) : (
          <span className="min-w-0 flex-1 truncate text-[11px] font-semibold uppercase tracking-wide text-muted-foreground" title={`${def.name} (F2 to rename)`}>
            {def.name}
          </span>
        )}
        <span className="flex shrink-0 opacity-50 transition-opacity group-focus-within/outline:opacity-100 group-hover/outline:opacity-100">
          <button className={hdrBtn} aria-label="New sheet" title="New sheet" onMouseDown={(e) => e.stopPropagation()} onClick={() => newSheet()}>
            <FolderPlus />
          </button>
          <button className={hdrBtn} aria-label="New table" title="New table" onMouseDown={(e) => e.stopPropagation()} onClick={() => newBlock("table")}>
            <Grid2x2Plus />
          </button>
          <button className={hdrBtn} aria-label="New list" title="New list" onMouseDown={(e) => e.stopPropagation()} onClick={() => newBlock("list")}>
            <ListPlus />
          </button>
        </span>
      </div>

      <div
        ref={treeRef}
        role="tree"
        aria-label="Sheets and blocks"
        tabIndex={0}
        onKeyDown={onKeyDown}
        onContextMenu={(e) => open(e, menuFor({ key: wKey, kind: "workbook", si: -1, bi: -1 }))}
        className="flex-1 overflow-auto py-1 outline-none"
      >
        {def.sheets.map((s, si) => {
          const sn: Node = { key: sKey(si), kind: "sheet", si, bi: -1 }
          const isCollapsed = collapsed.has(s.name)
          return (
            <div key={si} role="group">
              <div {...rowProps(sn)} className={cn("flex h-6 cursor-default items-center gap-1 pl-1.5 pr-2", activeKey === sn.key && "bg-accent")}>
                <button
                  tabIndex={-1}
                  aria-label={isCollapsed ? "Expand" : "Collapse"}
                  className="flex size-4 items-center justify-center text-muted-foreground"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => setOpen(s.name, isCollapsed)}
                >
                  {isCollapsed ? <ChevronRight className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                </button>
                {renaming === sn.key ? (
                  <InlineRename
                    aria-label="Sheet name"
                    value={s.name}
                    validate={(n) => schemaNameError(def, "sheet", n, { sheet: si })}
                    onCommit={(n) => {
                      if (collapsed.has(s.name)) setCollapsed((c) => new Set([...c].map((x) => (x === s.name ? n : x))))
                      renameSheet(file, si, n)
                      finishRename()
                    }}
                    onCancel={finishRename}
                  />
                ) : (
                  <span className="min-w-0 flex-1 truncate font-medium">{s.name}</span>
                )}
                {renaming !== sn.key && <span className="text-[11px] text-muted-foreground">{s.blocks.length}</span>}
              </div>
              {!isCollapsed &&
                s.blocks.map((b, bi) => {
                  const bn: Node = { key: bKey(si, bi), kind: "block", si, bi }
                  return (
                    <div key={bi} {...rowProps(bn)} className={cn("flex h-6 cursor-default items-center gap-1.5 pl-7 pr-2", activeKey === bn.key && "bg-accent")}>
                      {b.kind === "table" ? <Table2 className="size-3.5 shrink-0 text-muted-foreground" /> : <List className="size-3.5 shrink-0 text-muted-foreground" />}
                      {renaming === bn.key ? (
                        <InlineRename
                          aria-label={b.kind === "table" ? "Table name" : "List name"}
                          value={b.name}
                          validate={(n) => schemaNameError(def, "block", n, { sheet: si, block: bi })}
                          onCommit={(n) => (renameBlock(file, si, bi, n), finishRename())}
                          onCancel={finishRename}
                        />
                      ) : (
                        <span className="min-w-0 flex-1 truncate">{b.name}</span>
                      )}
                    </div>
                  )
                })}
            </div>
          )
        })}
        <p className="px-3 pt-3 text-[11px] leading-relaxed text-muted-foreground">
          Right-click for more · <kbd className="font-mono">F2</kbd> rename · <kbd className="font-mono">Del</kbd> delete
        </p>
      </div>
      <ContextMenu menu={menu} onClose={close} />
    </aside>
  )
}
