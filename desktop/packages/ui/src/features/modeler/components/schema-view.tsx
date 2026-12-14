import { FileJson, FolderOpen, List, Plus, Table2 } from "lucide-react"
import { useModeler } from "#stores/modeler"
import { useWelcome } from "#stores/welcome"
import { blockDefOf } from "#lib/workbook"
import { docTitle } from "#stores/workspace"
import { Badge, Button } from "#components/ui"
import { BlockTitle } from "#components/block-title"
import { addBlock, addSheet, promptNewSchema } from "../lib/schema-actions"
import { EmptyState } from "./empty-state"
import { SchemaTable } from "./schema-table"

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`

/** The Schema view. What it shows follows the selection: nothing open, a schema file, a sheet, or a table or list with its fields. */
export function SchemaView() {
  const schema = useModeler((s) => s.schema)
  const sel = useModeler((s) => s.sel)
  const importFile = useModeler((s) => s.importFile)

  if (!schema)
    return (
      <EmptyState icon={<FileJson />} title="No schema open" hint="A schema describes the sheets, tables and lists of a workbook.">
        <Button onClick={promptNewSchema}>
          <Plus /> New schema
        </Button>
        <Button onClick={() => void importFile("schema")}>
          <FolderOpen /> Open schema…
        </Button>
        <Button variant="ghost" onClick={() => useWelcome.getState().show()}>
          Welcome
        </Button>
      </EmptyState>
    )

  // the schema file itself
  if (!sel)
    return (
      <EmptyState icon={<FileJson />} title={docTitle(schema.file)} hint={schema.def.sheets.length ? `${plural(schema.def.sheets.length, "sheet")}. Add another one, or pick a table or list in the Explorer.` : "This schema has no sheets yet."}>
        <Button onClick={addSheet}>
          <Plus /> Add sheet
        </Button>
      </EmptyState>
    )

  const block = sel.block ? blockDefOf(schema.def, sel.sheet, sel.block) : undefined

  // a sheet
  if (!block) {
    const count = schema.def.sheets.find((s) => s.name === sel.sheet)?.blocks.length ?? 0
    return (
      <EmptyState title={sel.sheet} hint={count ? `${plural(count, "table or list")} so far. Add another.` : "This sheet has no tables or lists yet."}>
        <Button onClick={() => addBlock(sel.sheet, "table")}>
          <Table2 /> Add table
        </Button>
        <Button onClick={() => addBlock(sel.sheet, "list")}>
          <List /> Add list
        </Button>
      </EmptyState>
    )
  }

  // a table or list
  const fields = block.kind === "table" ? block.columns : block.items
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <BlockTitle name={block.name} kind={block.kind} />
        <Badge>{block.kind}</Badge>
        <span className="text-muted-foreground">{plural(fields.length, "field")}</span>
      </div>
      <SchemaTable key={`${schema.file}/${sel.sheet}/${block.name}`} sheet={sel.sheet} block={block} />
    </div>
  )
}
