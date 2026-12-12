import { validateWorkbook, type BlockDef, type CellIssue, type WorkbookData, type WorkbookDef } from "@sheet-tools/core"

/** Cell problems of one block, keyed "row:col" (a row of -1 is a problem with the block itself and is left out). */
export function issueMap(issues: CellIssue[], sheet: string, block: string): Map<string, string> {
  const m = new Map<string, string>()
  for (const i of issues) if (i.sheet === sheet && i.block === block && i.row >= 0) m.set(`${i.row}:${i.col}`, i.message)
  return m
}

/** The schema definition that describes a data workbook, matched by workbook name. */
export function findDef(schemas: Record<string, WorkbookDef>, data: WorkbookData): { file: string; def: WorkbookDef } | undefined {
  for (const [file, def] of Object.entries(schemas)) if (def.name === data.name) return { file, def }
  return undefined
}

export function validateWithSchemas(data: WorkbookData, schemas: Record<string, WorkbookDef>) {
  const found = findDef(schemas, data)
  return { schemaFile: found?.file, def: found?.def, issues: found ? validateWorkbook(data, found.def) : [] }
}

export function blockDefOf(def: WorkbookDef | undefined, sheet: string, block: string): BlockDef | undefined {
  return def?.sheets.find((s) => s.name === sheet)?.blocks.find((b) => b.name === block)
}

