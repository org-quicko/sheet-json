import { List, Save, Table2 } from "lucide-react"
import { useModeler } from "#stores/modeler"
import { blockDefOf } from "#lib/workbook"
import { formatKeys } from "#lib/utils"
import { Badge, Button, Kbd } from "#components/ui"
import type { RenderGrid } from "#lib/model-bindings"
import { SchemaTable } from "./schema-table"
import { DataTab } from "./data-tab"

/** The open block: its fields when a schema is open (Schema view), or its grid when a workbook is open (Data view). */
export function BlockView({ renderGrid }: { renderGrid: RenderGrid }) {
  const model = useModeler((s) => s.model)!
  const sel = useModeler((s) => s.sel)
  const tab = useModeler((s) => s.tab)
  const dataFile = useModeler((s) => s.dataFile)
  const saveAll = useModeler((s) => s.saveAll)
  const block = sel ? blockDefOf(model.def, sel.sheet, sel.block) : undefined
  if (!sel || !block)
    return <p className="m-auto text-muted-foreground">Select a table or list in the model to see its schema and data.</p>
  const fields = block.kind === "table" ? block.columns : block.items
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-3 border-b border-border px-3 pt-2">
        <div className="flex min-w-0 items-center gap-2 pb-2">
          {block.kind === "list" ? <List className="size-4 shrink-0 text-muted-foreground" /> : <Table2 className="size-4 shrink-0 text-muted-foreground" />}
          <span className="truncate text-muted-foreground">
            {tab === "data" ? dataFile : model.file} › {sel.sheet} ›
          </span>
          <h2 className="truncate text-base font-semibold">{block.name}</h2>
          <Badge>{block.kind}</Badge>
          {tab === "schema" && <span className="text-muted-foreground">{fields.length} {fields.length === 1 ? "field" : "fields"}</span>}
        </div>
        <div className="flex-1" />
        <Button className="mb-2" onClick={() => void saveAll()} title="Save the model and its workbooks">
          <Save /> Save all <Kbd>{formatKeys("$mod+s")}</Kbd>
        </Button>
      </div>
      {tab === "schema" ? <SchemaTable key={`${sel.sheet}/${block.name}`} sheet={sel.sheet} block={block} /> : <DataTab sheet={sel.sheet} block={block.name} renderGrid={renderGrid} />}
    </div>
  )
}
