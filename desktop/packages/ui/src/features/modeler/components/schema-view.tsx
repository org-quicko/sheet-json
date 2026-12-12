import { List, Table2 } from "lucide-react"
import { useModeler } from "#stores/modeler"
import { blockDefOf } from "#lib/workbook"
import { Badge } from "#components/ui"
import { SchemaTable } from "./schema-table"

/** The Schema view: the fields of the selected table or list of the open schema, one row per field. */
export function SchemaView() {
  const schema = useModeler((s) => s.schema)
  const sel = useModeler((s) => s.sel)
  const block = schema && sel ? blockDefOf(schema.def, sel.sheet, sel.block) : undefined
  if (!schema || !sel || !block) return <p className="m-auto text-muted-foreground">Open a table or list of a schema in the Explorer.</p>
  const fields = block.kind === "table" ? block.columns : block.items
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-border px-3 py-2">
        {block.kind === "list" ? <List className="size-4 shrink-0 text-muted-foreground" /> : <Table2 className="size-4 shrink-0 text-muted-foreground" />}
        <span className="truncate text-muted-foreground">
          {schema.file} › {sel.sheet} ›
        </span>
        <h2 className="truncate text-base font-semibold">{block.name}</h2>
        <Badge>{block.kind}</Badge>
        <span className="text-muted-foreground">{fields.length} {fields.length === 1 ? "field" : "fields"}</span>
      </div>
      <SchemaTable key={`${schema.file}/${sel.sheet}/${block.name}`} sheet={sel.sheet} block={block} />
    </div>
  )
}
