import { useState } from "react"
import { Copy, Download, FileJson, List, Table2, X } from "lucide-react"
import { workbookToJsonSchemaText, type BlockDef } from "@sheet-tools/core"
import { useStore, type Doc } from "#stores/workspace"
import { cn, formatKeys } from "#lib/utils"
import { Button, Kbd } from "#components/ui"
import { ResizeHandle, usePanelWidth } from "#components/resizable"
import { highlightJson } from "./json-view"

type View = "outline" | "json"

const fieldsOf = (b: BlockDef) => (b.kind === "table" ? b.columns : b.items)

/** Read-only view of the schema the data file owns: its structure as an outline, or the JSON Schema it is saved as. */
export function StructurePanel({ doc }: { doc: Doc }) {
  const [view, setView] = useState<View>("outline")
  const panel = usePanelWidth("structure", 340, 240, 640)
  const setStructure = useStore((s) => s.setStructure)
  const setSel = useStore((s) => s.setSel)
  const toast = useStore((s) => s.toast)
  const exportSchema = useStore((s) => s.exportSchema)
  const def = doc.def
  if (!def) return null
  const json = workbookToJsonSchemaText(def)
  const tab = (id: View, label: string) => (
    <button
      role="tab"
      aria-selected={view === id}
      onClick={() => setView(id)}
      className={cn("border-b-2 border-transparent px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground", view === id && "border-ring font-semibold text-foreground")}
    >
      {label}
    </button>
  )
  return (
    <aside className="relative flex shrink-0 flex-col border-l border-border" style={{ width: panel.width }} aria-label="Structure">
      <ResizeHandle panel={panel} edge="left" label="Resize structure panel" />
      <div className="flex items-center justify-between border-b border-border py-1 pl-1 pr-1.5">
        <div role="tablist" className="flex">
          {tab("outline", "Outline")}
          {tab("json", "Schema JSON")}
        </div>
        <Button variant="ghost" size="icon" className="size-6" aria-label="Close structure panel" title={`Close (${formatKeys("$mod+Alt+b")})`} onClick={() => setStructure(false)}>
          <X />
        </Button>
      </div>
      {view === "outline" ? (
        <div className="flex-1 overflow-auto p-2 text-[13px]">
          <div className="flex items-center gap-2 px-1.5 py-1 font-semibold">
            <FileJson className="size-3.5 text-muted-foreground" /> {def.name}
          </div>
          {def.sheets.map((s, si) => (
            <div key={s.name} className="ml-3 border-l border-border pl-2">
              <div className="px-1.5 py-1 text-muted-foreground">{s.name}</div>
              {s.blocks.map((b, bi) => (
                <div key={b.name} className="ml-2">
                  <button
                    className={cn("flex w-full items-center gap-2 rounded px-1.5 py-1 text-left hover:bg-muted", si === doc.sel.sheet && bi === doc.sel.block && "bg-muted font-medium")}
                    onClick={() => (setSel(doc.file, { sheet: si, block: bi, r: 0, c: 0 }), useStore.getState().requestFocus())}
                  >
                    {b.kind === "table" ? <Table2 className="size-3.5 text-muted-foreground" /> : <List className="size-3.5 text-muted-foreground" />}
                    <span className="truncate">{b.name}</span>
                  </button>
                  <ul className="ml-6 border-l border-border pl-2">
                    {fieldsOf(b).map((f) => (
                      <li key={f.name} className="flex items-center gap-2 py-0.5 text-xs">
                        <span className="truncate font-mono">{f.name}</span>
                        <Kbd>{f.type}</Kbd>
                        {f.required && <span className="text-destructive" title="Required">*</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {s.blocks.length === 0 && <p className="px-3 py-1 text-xs text-muted-foreground">No tables or lists yet</p>}
            </div>
          ))}
          <p className="px-2 pt-3 text-xs text-muted-foreground">Double-click a column header (or a list key) to define its type and rules.</p>
        </div>
      ) : (
        <>
          <div className="flex items-center border-b border-border px-3 py-1.5">
            <span className="flex-1 text-xs text-muted-foreground">Saved next to the data as {doc.file.split(/[\\/]/).pop()?.replace(/(\.data)?\.json$/, "")}.schema.json</span>
            <Button size="sm" variant="ghost" className="mr-1" onClick={() => void exportSchema(doc.file)}>
              <Download /> Export
            </Button>
            <Button
              size="sm"
              onClick={async () => {
                await navigator.clipboard?.writeText(json)
                toast("Schema copied")
              }}
            >
              <Copy /> Copy
            </Button>
          </div>
          <pre className="m-0 flex-1 overflow-auto p-3 font-mono text-xs leading-relaxed">{highlightJson(json)}</pre>
        </>
      )}
    </aside>
  )
}
