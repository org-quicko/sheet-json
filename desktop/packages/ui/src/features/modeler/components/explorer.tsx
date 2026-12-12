import { useState } from "react"
import { ChevronDown, ChevronRight, Copy, FilePlus2, FileJson, FileSpreadsheet, List, Pencil, Plus, Sparkles, Table2, Trash2 } from "lucide-react"
import type { ModelOp } from "@sheet-tools/core"
import { useModeler } from "#stores/modeler"
import { useStore } from "#stores/workspace"
import { cn, fileKind, stripExt } from "#lib/utils"
import { Button } from "#components/ui"
import { ContextMenu, useContextMenu, type MenuItem } from "#components/context-menu"
import { ResizeHandle, usePanelWidth } from "#components/resizable"

const toast = (m: string) => useStore.getState().toast(m, "error")
const run = (op: ModelOp) => void useModeler.getState().requestOp(op).then((e) => e && toast(e))
const ask = (title: string, label: string, initial: string, confirmLabel: string, onSubmit: (v: string) => void) => useStore.getState().askPrompt({ title, label, initial, confirmLabel, onSubmit })

/** Next unused "base_N" among names. */
const nextName = (base: string, taken: string[]) => {
  let n = taken.length + 1
  while (taken.includes(`${base}_${n}`)) n++
  return `${base}_${n}`
}

function Row({ depth, children, selected, onClick, onContextMenu, node, expanded, onToggle }: { depth: number; children: React.ReactNode; selected?: boolean; onClick?: () => void; onContextMenu?: (e: React.MouseEvent) => void; node: string; expanded?: boolean; onToggle?: () => void }) {
  return (
    <div
      role="treeitem"
      aria-selected={!!selected}
      aria-expanded={expanded}
      tabIndex={0}
      data-node={node}
      style={{ paddingLeft: 8 + depth * 14 }}
      className={cn("flex cursor-default items-center gap-1.5 rounded py-1 pr-2 outline-none hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring", selected && "bg-muted font-medium")}
      onClick={onClick}
      onContextMenu={onContextMenu}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.preventDefault(), onClick?.())
        else if (e.key === "ArrowRight" && expanded === false) (e.preventDefault(), onToggle?.())
        else if (e.key === "ArrowLeft" && expanded) (e.preventDefault(), onToggle?.())
        else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault()
          const all = [...(e.currentTarget.closest("[role=tree]")?.querySelectorAll<HTMLElement>("[data-node]") ?? [])]
          all[all.indexOf(e.currentTarget) + (e.key === "ArrowDown" ? 1 : -1)]?.focus()
        }
      }}
    >
      {expanded === undefined ? (
        <span className="size-3.5 shrink-0" />
      ) : (
        <button tabIndex={-1} aria-label={expanded ? "Collapse" : "Expand"} className="shrink-0 text-muted-foreground" onClick={(e) => (e.stopPropagation(), onToggle?.())}>
          {expanded ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
        </button>
      )}
      {children}
    </div>
  )
}

/** The Explorer: schemas and data in two sections. The open schema (and the open data file) unfold into sheets and blocks. */
export function Explorer() {
  const model = useModeler((s) => s.model)
  const models = useModeler((s) => s.models)
  const instances = useModeler((s) => s.instances)
  const sel = useModeler((s) => s.sel)
  const tab = useModeler((s) => s.tab)
  const dataFile = useModeler((s) => s.dataFile)
  const docs = useStore((s) => s.docs)
  const files = useStore((s) => s.files)
  const { menu, open, close } = useContextMenu()
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const panel = usePanelWidth("modeler-tree", 260, 180, 520)
  const toggle = (k: string) => setClosed((c) => (c.has(k) ? new Set([...c].filter((x) => x !== k)) : new Set(c).add(k)))
  const m = useModeler.getState()
  const dataFiles = files.filter((f) => fileKind(f) === "data").sort((a, b) => a.localeCompare(b))

  const newSchema = () => ask("New schema", "Name (saved as <name>.schema.json)", "schema_1", "Create", (n) => void m.newModel(n))
  const newWorkbook = () => {
    if (!model) return toast("Open a schema first: a new workbook follows the schema that is open.")
    ask("New workbook", `Workbook name (saved as <name>.data.json, follows ${model.file})`, nextName("data", instances.map((f) => f.replace(/\.data\.json$/, ""))), "Create", (n) => void m.createInstance(n))
  }
  const generate = (e: React.MouseEvent) =>
    open(e, dataFiles.length ? dataFiles.map((f): MenuItem => ({ label: f, icon: <FileSpreadsheet />, run: () => void m.generateFromData(f) })) : [{ label: "No workbooks in the workspace", disabled: true, run: () => {} }])
  const addSheet = () => ask("Add sheet", "Sheet name", nextName("sheet", model?.def.sheets.map((s) => s.name) ?? []), "Add", (name) => run({ t: "addSheet", name }))
  const addBlock = (sheet: string, kind: "table" | "list") => {
    const blocks = model?.def.sheets.find((s) => s.name === sheet)?.blocks.map((b) => b.name) ?? []
    ask(kind === "table" ? "New table" : "New list", "Name", nextName(kind, blocks), "Create", (name) => {
      void m.requestOp({ t: "addBlock", sheet, kind, name }).then((e) => (e ? toast(e) : m.select(sheet, name)))
    })
  }
  const sheetMenu = (sheet: string): MenuItem[] => [
    { label: "New table…", icon: <Table2 />, run: () => addBlock(sheet, "table") },
    { label: "New list…", icon: <List />, run: () => addBlock(sheet, "list") },
    "separator",
    { label: "Rename sheet…", icon: <Pencil />, run: () => ask("Rename sheet", "Sheet name", sheet, "Rename", (to) => run({ t: "renameSheet", sheet, to })) },
    { label: "Remove sheet", icon: <Trash2 />, danger: true, run: () => run({ t: "removeSheet", sheet }) },
  ]
  const blockMenu = (sheet: string, block: string): MenuItem[] => [
    { label: "Rename…", icon: <Pencil />, run: () => ask("Rename block", "Name", block, "Rename", (to) => run({ t: "renameBlock", sheet, block, to })) },
    { label: "Remove", icon: <Trash2 />, danger: true, run: () => run({ t: "removeBlock", sheet, block }) },
  ]
  const fileOps = (f: string): MenuItem[] => [
    { label: "Rename", icon: <Pencil />, run: () => ask("Rename file", "Name", stripExt(stripExt(f)), "Rename", (n) => void useStore.getState().renameFile(f, n).then(() => m.refresh())) },
    { label: "Duplicate", icon: <Copy />, run: () => void useStore.getState().duplicateFile(f).then(() => m.refresh()) },
    { label: "Delete", icon: <Trash2 />, danger: true, run: () => window.confirm(`Delete ${f} from this workspace? This cannot be undone.`) && void useStore.getState().deleteFile(f).then(() => m.refresh()) },
  ]
  const dataMenu = (f: string): MenuItem[] => [{ label: "Generate schema from this workbook", icon: <Sparkles />, run: () => void m.generateFromData(f) }, "separator", ...fileOps(f)]
  const schemaMenu = (f: string): MenuItem[] => [{ label: "New workbook from this schema", icon: <FilePlus2 />, run: () => void m.openSchema(f).then(newWorkbook) }, "separator", ...fileOps(f)]

  const section = (label: string, actions: React.ReactNode) => (
    <div className="flex items-center gap-1 px-2 pb-1 pt-3">
      <span className="flex-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
      {actions}
    </div>
  )
  const blocksOf = (file: string, view: "schema" | "data") =>
    !closed.has(`${view}:${file}`) && model
      ? model.def.sheets.map((s) => (
          <div key={s.name}>
            <Row depth={1} node={`sheet:${view}:${s.name}`} expanded={!closed.has(`s:${view}:${s.name}`)} onToggle={() => toggle(`s:${view}:${s.name}`)} onClick={() => toggle(`s:${view}:${s.name}`)} onContextMenu={view === "schema" ? (e) => open(e, sheetMenu(s.name)) : undefined}>
              <span className="truncate">{s.name}</span>
            </Row>
            {!closed.has(`s:${view}:${s.name}`) &&
              s.blocks.map((b) => (
                <Row
                  key={b.name}
                  depth={2}
                  node={`block:${view}:${s.name}/${b.name}`}
                  selected={tab === view && sel?.sheet === s.name && sel.block === b.name}
                  onClick={() => (view === "schema" ? void m.openSchema(file, s.name, b.name) : void m.openData(file, s.name, b.name))}
                  onContextMenu={view === "schema" ? (e) => open(e, blockMenu(s.name, b.name)) : undefined}
                >
                  {b.kind === "list" ? <List className="size-3.5 shrink-0 text-muted-foreground" /> : <Table2 className="size-3.5 shrink-0 text-muted-foreground" />}
                  <span className="truncate">{b.name}</span>
                  {view === "schema" && <span className="ml-auto text-[11px] text-muted-foreground">{b.kind === "table" ? b.columns.length : b.items.length}</span>}
                </Row>
              ))}
            {!closed.has(`s:${view}:${s.name}`) && s.blocks.length === 0 && <p className="py-1 text-muted-foreground" style={{ paddingLeft: 8 + 2 * 14 + 20 }}>No tables or lists</p>}
          </div>
        ))
      : null
  const iconBtn = (label: string, icon: React.ReactNode, onClick: (e: React.MouseEvent) => void, disabled?: boolean) => (
    <Button variant="ghost" size="icon" className="size-6" aria-label={label} title={label} disabled={disabled} onClick={onClick}>
      {icon}
    </Button>
  )

  return (
    <aside className="group/tree relative flex shrink-0 flex-col border-r border-border bg-surface" style={{ width: panel.width }} aria-label="Explorer">
      <ResizeHandle panel={panel} edge="right" label="Resize explorer" />
      <div className="px-3 py-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Explorer</span>
      </div>
      <div role="tree" aria-label="Explorer" className="flex-1 overflow-auto px-2 pb-2">
        {section("Schemas", <>{iconBtn("New schema", <FilePlus2 />, newSchema)}{iconBtn("Add sheet to the open schema", <Plus />, addSheet, !model)}</>)}
        {models.map((f) => {
          const isOpen = model?.file === f
          return (
            <div key={f}>
              <Row depth={0} node={`schema:${f}`} selected={isOpen && tab === "schema" && !sel} expanded={isOpen ? !closed.has(`schema:${f}`) : undefined} onToggle={() => toggle(`schema:${f}`)} onClick={() => (isOpen ? toggle(`schema:${f}`) : void m.openSchema(f))} onContextMenu={(e) => open(e, schemaMenu(f))}>
                <FileJson className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate" title={f}>{f}</span>
                {isOpen && model.dirty && <span className="ml-auto size-1.5 shrink-0 rounded-full bg-ring" aria-label="Unsaved changes" />}
              </Row>
              {isOpen && blocksOf(f, "schema")}
            </div>
          )
        })}
        {models.length === 0 && <p className="px-2 py-1 text-muted-foreground">No schemas yet.</p>}

        {section("Data", <>{iconBtn("New workbook", <FilePlus2 />, newWorkbook)}{iconBtn("Generate a schema from a workbook", <Sparkles />, generate)}</>)}
        {dataFiles.map((f) => {
          const isOpen = dataFile === f
          return (
            <div key={f}>
              <Row depth={0} node={`file:${f}`} selected={isOpen && tab === "data" && !sel} expanded={isOpen && tab === "data" ? !closed.has(`data:${f}`) : undefined} onToggle={() => toggle(`data:${f}`)} onClick={() => (isOpen && tab === "data" ? toggle(`data:${f}`) : void m.openData(f))} onContextMenu={(e) => open(e, dataMenu(f))}>
                <FileSpreadsheet className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate" title={f}>{f}</span>
                {docs[f]?.dirty && <span className="ml-auto size-1.5 shrink-0 rounded-full bg-ring" aria-label="Unsaved changes" />}
              </Row>
              {isOpen && tab === "data" && blocksOf(f, "data")}
            </div>
          )
        })}
        {dataFiles.length === 0 && <p className="px-2 py-1 text-muted-foreground">No workbooks yet.</p>}
      </div>
      <ContextMenu menu={menu} onClose={close} />
    </aside>
  )
}
