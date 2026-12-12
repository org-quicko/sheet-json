import { useState } from "react"
import { ChevronDown, ChevronRight, Database, FilePlus2, FileSpreadsheet, FileUp, FolderPlus, List, Pencil, Plus, Sparkles, Table2, Trash2 } from "lucide-react"
import type { ModelOp } from "@sheet-tools/core"
import { useModeler } from "#stores/modeler"
import { useStore } from "#stores/workspace"
import { cn, fileKind } from "#lib/utils"
import { Button, Select } from "#components/ui"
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

/** The model as a tree, like the schema tree of a database tool: model → sheets → blocks, then the data files bound to it. */
export function ModelTree() {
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

  const newModel = () => ask("New model", "Name (saved as <name>.schema.json)", "model_1", "Create", (n) => void m.newModel(n))
  const generate = (e: React.MouseEvent) => {
    const dataFiles = files.filter((f) => fileKind(f) === "data")
    open(e, dataFiles.length ? dataFiles.map((f): MenuItem => ({ label: f, icon: <FileSpreadsheet />, run: () => void m.generateFromData(f) })) : [{ label: "No workbooks in the workspace", disabled: true, run: () => {} }])
  }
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

  return (
    <aside className="group/tree relative flex shrink-0 flex-col border-r border-border bg-surface" style={{ width: panel.width }} aria-label="Model explorer">
      <ResizeHandle panel={panel} edge="right" label="Resize model explorer" />
      <div className="flex items-center gap-1 px-3 py-2">
        <span className="flex-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Model</span>
        <Button variant="ghost" size="icon" className="size-6" aria-label="New model" title="New model" onClick={newModel}>
          <FolderPlus />
        </Button>
        <Button variant="ghost" size="icon" className="size-6" aria-label="Generate model from workbook" title="Generate a model from an existing workbook" onClick={generate}>
          <Sparkles />
        </Button>
        <Button variant="ghost" size="icon" className="size-6" aria-label="Add sheet" title="Add sheet" disabled={!model} onClick={addSheet}>
          <Plus />
        </Button>
      </div>
      {models.length > 1 && model && (
        <div className="px-2 pb-2">
          <Select aria-label="Model" className="w-full" value={model.file} onChange={(e) => void m.openModel(e.target.value)}>
            {models.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </Select>
        </div>
      )}
      <div role="tree" aria-label="Model" className="flex-1 overflow-auto px-2 pb-2">
        {!model && (
          <div className="flex flex-col gap-2 px-2 py-3 text-muted-foreground">
            <p>No model in this workspace yet.</p>
            <Button variant="default" onClick={newModel}>
              <FileUp /> New model
            </Button>
            <Button onClick={generate}>
              <Sparkles /> Generate from a workbook
            </Button>
          </div>
        )}
        {model && (
          <>
            <Row depth={0} node="model" expanded={!closed.has("model")} onToggle={() => toggle("model")} onClick={() => toggle("model")}>
              <Database className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate font-semibold" title={model.file}>{model.def.name}</span>
              {model.dirty && <span className="ml-auto size-1.5 shrink-0 rounded-full bg-ring" aria-label="Unsaved changes" />}
            </Row>
            {!closed.has("model") &&
              model.def.sheets.map((s) => (
                <div key={s.name}>
                  <Row depth={1} node={`sheet:${s.name}`} expanded={!closed.has(`s:${s.name}`)} onToggle={() => toggle(`s:${s.name}`)} onClick={() => toggle(`s:${s.name}`)} onContextMenu={(e) => open(e, sheetMenu(s.name))}>
                    <span className="truncate">{s.name}</span>
                  </Row>
                  {!closed.has(`s:${s.name}`) &&
                    s.blocks.map((b) => (
                      <Row key={b.name} depth={2} node={`block:${s.name}/${b.name}`} selected={sel?.sheet === s.name && sel.block === b.name} onClick={() => m.select(s.name, b.name)} onContextMenu={(e) => open(e, blockMenu(s.name, b.name))}>
                        {b.kind === "list" ? <List className="size-3.5 shrink-0 text-muted-foreground" /> : <Table2 className="size-3.5 shrink-0 text-muted-foreground" />}
                        <span className="truncate">{b.name}</span>
                        <span className="ml-auto text-[11px] text-muted-foreground">{b.kind === "table" ? b.columns.length : b.items.length}</span>
                      </Row>
                    ))}
                  {!closed.has(`s:${s.name}`) && s.blocks.length === 0 && <p className="py-1 text-muted-foreground" style={{ paddingLeft: 8 + 2 * 14 + 20 }}>No tables or lists</p>}
                </div>
              ))}
            <Row depth={0} node="data" expanded={!closed.has("data")} onToggle={() => toggle("data")} onClick={() => toggle("data")} onContextMenu={(e) => open(e, [{ label: "New workbook…", icon: <FilePlus2 />, run: () => ask("New workbook", "Workbook name (saved as <name>.data.json)", "data_1", "Create", (n) => void m.createInstance(n)) }])}>
              <FileSpreadsheet className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="font-semibold">Workbooks</span>
              <span className="ml-auto text-[11px] text-muted-foreground">{instances.length}</span>
            </Row>
            {!closed.has("data") &&
              instances.map((f) => (
                <Row key={f} depth={1} node={`file:${f}`} selected={tab === "data" && dataFile === f} onClick={() => (void m.setDataFile(f), m.setTab("data"))}>
                  <FileSpreadsheet className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{f}</span>
                  {docs[f]?.dirty && <span className="ml-auto size-1.5 shrink-0 rounded-full bg-ring" aria-label="Unsaved changes" />}
                </Row>
              ))}
            {!closed.has("data") && (
              <button className="flex w-full items-center gap-1.5 rounded py-1 text-left text-muted-foreground hover:bg-muted" style={{ paddingLeft: 8 + 14 + 20 }} onClick={() => ask("New workbook", "Workbook name (saved as <name>.data.json)", nextName("data", instances.map((f) => f.replace(/\.data\.json$/, ""))), "Create", (n) => void m.createInstance(n))}>
                <Plus className="size-3.5" /> New workbook
              </button>
            )}
          </>
        )}
      </div>
      <ContextMenu menu={menu} onClose={close} />
    </aside>
  )
}
