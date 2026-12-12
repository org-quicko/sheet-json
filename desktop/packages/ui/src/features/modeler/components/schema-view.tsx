import { List, Plus, Table2 } from "lucide-react"
import { useModeler } from "#stores/modeler"
import { blockDefOf } from "#lib/workbook"
import { Badge, Button } from "#components/ui"
import { BlockTitle } from "#components/block-title"
import { addBlock, addSheet } from "../lib/schema-actions"
import { SchemaTable } from "./schema-table"

/** The Schema view: the fields of the selected table or list of the open schema, one row per field, with the actions that add sheets, tables and lists. */
export function SchemaView() {
  const schema = useModeler((s) => s.schema)
  const sel = useModeler((s) => s.sel)
  if (!schema) return <p className="m-auto text-muted-foreground">Open a schema in the Explorer.</p>
  const sheet = sel?.sheet ?? schema.def.sheets[0]?.name
  const block = sel ? blockDefOf(schema.def, sel.sheet, sel.block) : undefined
  const fields = block ? (block.kind === "table" ? block.columns : block.items) : []
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        {block ? (
          <>
            <BlockTitle name={block.name} kind={block.kind} />
            <Badge>{block.kind}</Badge>
            <span className="text-muted-foreground">{fields.length} {fields.length === 1 ? "field" : "fields"}</span>
          </>
        ) : (
          <span className="text-muted-foreground">{sheet ? `${sheet} has no tables or lists yet` : "This schema has no sheets yet"}</span>
        )}
        <div className="flex-1" />
        <Button variant="ghost" onClick={addSheet}>
          <Plus /> Add sheet
        </Button>
        <Button variant="ghost" disabled={!sheet} onClick={() => sheet && addBlock(sheet, "table")}>
          <Table2 /> Add table
        </Button>
        <Button variant="ghost" disabled={!sheet} onClick={() => sheet && addBlock(sheet, "list")}>
          <List /> Add list
        </Button>
      </div>
      {block && sel ? <SchemaTable key={`${schema.file}/${sel.sheet}/${block.name}`} sheet={sel.sheet} block={block} /> : null}
    </div>
  )
}
