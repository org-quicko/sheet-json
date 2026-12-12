import { fileKind, toSchemaFileName, validateWorkbook, type BlockDef, type CellIssue, type WorkbookData, type WorkbookDef } from "@sheet-tools/core"

/** Cell problems of one block, keyed "row:col" (a row of -1 is a problem with the block itself and is left out). */
export function issueMap(issues: CellIssue[], sheet: string, block: string): Map<string, string> {
  const m = new Map<string, string>()
  for (const i of issues) if (i.sheet === sheet && i.block === block && i.row >= 0) m.set(`${i.row}:${i.col}`, i.message)
  return m
}

/** Problems with the data of a file, judged by the schema the file owns. */
export function validateDoc(doc: { data?: WorkbookData; def?: WorkbookDef }): CellIssue[] {
  return doc.data && doc.def ? validateWorkbook(doc.data, doc.def) : []
}

/** The explorer lists data files; a schema file shows on its own only when no data file owns it. */
export function splitFiles(files: string[]): { data: string[]; schemas: string[] } {
  const data = files.filter((f) => fileKind(f) === "data")
  const owned = new Set(data.map(toSchemaFileName))
  return { data, schemas: files.filter((f) => fileKind(f) === "schema" && !owned.has(f)) }
}

export function blockDefOf(def: WorkbookDef | undefined, sheet: string, block: string): BlockDef | undefined {
  return def?.sheets.find((s) => s.name === sheet)?.blocks.find((b) => b.name === block)
}


/** Renames a column or list key in the schema, keeping its rules. Does nothing if the name is unknown or already taken. */
export function renameFieldDef(def: WorkbookDef, sheet: string, block: string, from: string, to: string) {
  const bd = blockDefOf(def, sheet, block)
  const fields = bd && (bd.kind === "table" ? bd.columns : bd.items)
  const f = fields?.find((x) => x.name === from)
  if (f && !fields!.some((x) => x.name === to)) f.name = to
}
