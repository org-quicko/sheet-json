import { useState } from "react"
import { ChevronsDownUp, ChevronsUpDown, Copy, Download, X } from "lucide-react"
import { workbookToJsonSchemaText } from "@sheet-tools/core"
import { useStore, type Doc } from "#stores/workspace"
import { cn, formatKeys } from "#lib/utils"
import { Button } from "#components/ui"
import { ResizeHandle, usePanelWidth } from "#components/resizable"
import { highlightJson } from "./json-view"
import { Outline, outlineNodeIds } from "./outline"
import { useCollapsed } from "../hooks/use-collapsed"

type View = "outline" | "json"

/** Read-only view of the schema the data file owns: its structure as an outline, or the JSON Schema it is saved as. */
export function StructurePanel({ doc }: { doc: Doc }) {
  const [view, setView] = useState<View>("outline")
  const panel = usePanelWidth("structure", 340, 240, 640)
  const setStructure = useStore((s) => s.setStructure)
  const collapsed = useCollapsed()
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
        <span className="flex">
          {view === "outline" && (
            <>
              <Button variant="ghost" size="icon" className="size-6" aria-label="Expand all" title="Expand all" onClick={collapsed.expandAll}>
                <ChevronsUpDown />
              </Button>
              <Button variant="ghost" size="icon" className="size-6" aria-label="Collapse all" title="Collapse all" onClick={() => collapsed.collapseAll(outlineNodeIds(def))}>
                <ChevronsDownUp />
              </Button>
            </>
          )}
          <Button variant="ghost" size="icon" className="size-6" aria-label="Close structure panel" title={`Close (${formatKeys("$mod+Alt+b")})`} onClick={() => setStructure(false)}>
            <X />
          </Button>
        </span>
      </div>
      {view === "outline" ? (
        <Outline doc={doc} def={def} collapsed={collapsed} />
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
