import { fileKind, toSchemaFileName, validateWorkbook, type BlockDef, type CellIssue, type WorkbookData, type WorkbookDef } from "@sheet-tools/core"

/** Cell problems of one block, keyed "row:col" (a row of -1 is a problem with the block itself and is left out). */
export function issueMap(issues: CellIssue[], sheet: string, block: string): Map<string, string> {
  const m = new Map<string, string>()
  for (const i of issues) if (i.sheet === sheet && i.block === block && i.row >= 0) m.set(`${i.row}:${i.col}`, i.message)
  return m
}

type Checked = { data?: WorkbookData; def?: WorkbookDef; checkedBy?: { def: WorkbookDef } }

/** The rules the data of a file must follow: the schema it is checked against, or else the schema the file owns. */
export const rulesOf = (doc: Checked): WorkbookDef | undefined => doc.checkedBy?.def ?? doc.def

/** Problems with the data of a file, judged by its rules. */
export function validateDoc(doc: Checked): CellIssue[] {
  const rules = rulesOf(doc)
  if (!doc.data || !rules) return []
  // A person picks the schema a workbook is checked against, so a different workbook name is not a problem.
  return validateWorkbook(doc.data, doc.checkedBy ? { ...rules, name: doc.data.name } : rules)
}

/** Whether a schema file stands alone: no data file owns it, so it opens as a new, empty data file. */
export function isUnpairedSchema(file: string, files: string[]): boolean {
  return fileKind(file) === "schema" && !files.some((f) => fileKind(f) === "data" && toSchemaFileName(f) === file)
}

/** The explorer's single list of workbooks: data files (their schema rides along) and schemas with no data file yet. */
export function workbookFiles(files: string[]): string[] {
  return files.filter((f) => fileKind(f) === "data" || isUnpairedSchema(f, files)).sort((a, b) => a.localeCompare(b))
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
