import { List, Save, Table2 } from "lucide-react"
import { useModeler, type BlockTab } from "#stores/modeler"
import { blockDefOf } from "#lib/workbook"
import { cn, formatKeys } from "#lib/utils"
import { Badge, Button, Kbd } from "#components/ui"
import type { RenderGrid } from "#lib/model-bindings"
import { StructureTable } from "./structure-table"
import { DataTab } from "./data-tab"

const TABS: { id: BlockTab; label: string }[] = [
  { id: "structure", label: "Structure" },
  { id: "data", label: "Data" },
]

/** One block of the model with its two faces: the Structure of its fields, and the Data of a bound file. */
export function BlockView({ renderGrid }: { renderGrid: RenderGrid }) {
  const model = useModeler((s) => s.model)!
  const sel = useModeler((s) => s.sel)
  const tab = useModeler((s) => s.tab)
  const setTab = useModeler((s) => s.setTab)
  const saveAll = useModeler((s) => s.saveAll)
  const block = sel ? blockDefOf(model.def, sel.sheet, sel.block) : undefined
  if (!sel || !block)
    return <p className="m-auto text-muted-foreground">Select a table or list in the model to see its structure and data.</p>
  const fields = block.kind === "table" ? block.columns : block.items
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-3 border-b border-border px-3 pt-2">
        <div className="flex min-w-0 items-center gap-2 pb-2">
          {block.kind === "list" ? <List className="size-4 shrink-0 text-muted-foreground" /> : <Table2 className="size-4 shrink-0 text-muted-foreground" />}
          <span className="truncate text-muted-foreground">
            {model.def.name} › {sel.sheet} ›
          </span>
          <h2 className="truncate text-base font-semibold">{block.name}</h2>
          <Badge>{block.kind}</Badge>
          <span className="text-muted-foreground">{fields.length} {fields.length === 1 ? "field" : "fields"}</span>
        </div>
        <div role="tablist" aria-label="Block views" className="ml-4 flex self-end">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn("border-b-2 border-transparent px-4 py-2 font-medium text-muted-foreground hover:text-foreground", tab === t.id && "border-ring text-foreground")}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex-1" />
        <Button className="mb-2" onClick={() => void saveAll()} title="Save the model and its data files">
          <Save /> Save all <Kbd>{formatKeys("$mod+s")}</Kbd>
        </Button>
      </div>
      {tab === "structure" ? <StructureTable key={`${sel.sheet}/${block.name}`} sheet={sel.sheet} block={block} /> : <DataTab sheet={sel.sheet} block={block.name} renderGrid={renderGrid} />}
    </div>
  )
}
