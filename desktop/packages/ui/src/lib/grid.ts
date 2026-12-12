import { validateWorkbook, type BlockData, type BlockDef, type CellIssue, type CellValue, type FieldDef, type WorkbookDef, type WorkbookData } from "@sheet-tools/core"

export interface GridCol {
  name: string
  type?: string
  rule?: FieldDef
}

export function gridCols(block: BlockData, def?: BlockDef): GridCol[] {
  if (block["@entity"] === "list") return [{ name: "key" }, { name: "value" }]
  const defCols = def?.kind === "table" ? def.columns : []
  return block.header.map((name, i) => {
    const rule = defCols[i]?.name === name ? defCols[i] : defCols.find((c) => c.name === name)
    return { name, type: rule?.type, rule }
  })
}

export function rowCount(block: BlockData): number {
  return block["@entity"] === "table" ? block.rows.length : block.items.length
}

export function cellValue(block: BlockData, r: number, c: number): unknown {
  if (block["@entity"] === "table") return block.rows[r]?.[c]
  const entry = Object.entries(block.items[r] ?? {})[0]
  return entry ? (c === 0 ? entry[0] : entry[1]) : undefined
}

export function displayValue(v: unknown): string {
  if (v === null || v === undefined) return ""
  if (typeof v === "object") return JSON.stringify(v)
  return String(v)
}

/** Parses typed text into the cell value that fits the column rule. */
export function coerceInput(text: string, rule?: FieldDef): CellValue {
  const trimmed = text.trim()
  if (!rule) {
    if (trimmed === "") return null
    if (/^-?\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed)
    if (trimmed === "true") return true
    if (trimmed === "false") return false
    if (trimmed === "null") return null
    return text
  }
  if (trimmed === "") return rule.nullAllowed ? null : ""
  switch (rule.type) {
    case "number":
    case "integer":
      return Number.isFinite(Number(trimmed)) ? Number(trimmed) : text
    case "boolean":
      return trimmed === "true" ? true : trimmed === "false" ? false : text
    case "object":
    case "array":
      try {
        return JSON.parse(trimmed)
      } catch {
        return text
      }
    default:
      return text
  }
}

function listRule(def: BlockDef | undefined, key: string): FieldDef | undefined {
  return def?.kind === "list" ? def.items.find((i) => i.name === key) : undefined
}

/** Mutates the (cloned) block in place. */
export function setCell(block: BlockData, def: BlockDef | undefined, r: number, c: number, text: string) {
  if (block["@entity"] === "table") {
    const cols = gridCols(block, def)
    const row = block.rows[r]
    if (!row) return
    while (row.length < block.header.length) row.push(null)
    row[c] = coerceInput(text, cols[c]?.rule)
    return
  }
  const item = block.items[r]
  if (!item) return
  const [key, value] = Object.entries(item)[0] ?? ["", null]
  if (c === 0) {
    if (text.trim()) block.items[r] = { [text.trim()]: value as CellValue }
    return
  }
  else block.items[r] = { [key]: coerceInput(text, listRule(def, key)) }
}

export function insertRow(block: BlockData, def: BlockDef | undefined, at: number) {
  if (block["@entity"] === "table") {
    const cols = gridCols(block, def)
    block.rows.splice(at, 0, cols.map((c) => (c.rule?.nullAllowed ? null : defaultFor(c.rule))))
  } else {
    const used = new Set(block.items.map((i) => Object.keys(i)[0]))
    const free = def?.kind === "list" ? def.items.find((i) => !used.has(i.name)) : undefined
    let key = free?.name ?? "key"
    for (let n = 2; !free && used.has(key); n++) key = `key_${n}`
    block.items.splice(at, 0, { [key]: free?.nullAllowed ? null : defaultFor(free) })
  }
}

function defaultFor(rule?: FieldDef): CellValue {
  if (!rule) return null
  switch (rule.type) {
    case "number":
    case "integer":
      return rule.minimum !== undefined && rule.minimum > 0 ? rule.minimum : 0
    case "boolean":
      return false
    case "object":
      return {}
    case "array":
      return []
    default:
      return rule.enum?.[0] ?? ""
  }
}

export function deleteRows(block: BlockData, from: number, to: number) {
  const count = to - from + 1
  if (block["@entity"] === "table") block.rows.splice(from, count)
  else block.items.splice(from, count)
}

export function fillDown(block: BlockData, def: BlockDef | undefined, r: number, c: number) {
  if (r <= 0) return
  const text = displayValue(cellValue(block, r - 1, c))
  setCell(block, def, r, c, text)
}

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

/** Tab separated text for a rectangular selection. */
export function toTsv(block: BlockData, r1: number, c1: number, r2: number, c2: number): string {
  const lines: string[] = []
  for (let r = r1; r <= r2; r++) {
    const cells: string[] = []
    for (let c = c1; c <= c2; c++) cells.push(displayValue(cellValue(block, r, c)).replace(/[\t\r\n]+/g, " "))
    lines.push(cells.join("\t"))
  }
  return lines.join("\n")
}
