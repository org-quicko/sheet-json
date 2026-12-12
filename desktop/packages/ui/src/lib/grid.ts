import { validateWorkbook, type FieldType, type BlockData, type BlockDef, type CellIssue, type CellValue, type FieldDef, type WorkbookDef, type WorkbookData } from "@sheet-tools/core"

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

/** Converts one value to a column type where that is unambiguous. Returns `ok: false` and the value unchanged when it cannot be. */
export function convertValue(v: CellValue | undefined, type: FieldType): { value: CellValue; ok: boolean } {
  if (v === null || v === undefined) return { value: null, ok: true }
  const asText = typeof v === "string" ? v.trim() : undefined
  switch (type) {
    case "string":
      return { value: typeof v === "string" ? v : typeof v === "object" ? JSON.stringify(v) : String(v), ok: true }
    case "number":
    case "integer": {
      const n = typeof v === "number" ? v : asText !== undefined && asText !== "" ? Number(asText) : NaN
      return Number.isFinite(n) && (type === "number" || Number.isInteger(n)) ? { value: n, ok: true } : { value: v, ok: false }
    }
    case "boolean":
      if (typeof v === "boolean") return { value: v, ok: true }
      return asText === "true" || asText === "false" ? { value: asText === "true", ok: true } : { value: v, ok: false }
    case "object":
    case "array": {
      const isRight = (x: unknown) => (type === "array" ? Array.isArray(x) : typeof x === "object" && x !== null && !Array.isArray(x))
      if (isRight(v)) return { value: v, ok: true }
      if (asText) {
        try {
          const parsed = JSON.parse(asText)
          if (isRight(parsed)) return { value: parsed as CellValue, ok: true }
        } catch {
          /* fall through */
        }
      }
      return { value: v, ok: false }
    }
  }
}

/** Name for a column added by typing into the empty area: column_1, column_2 … */
function nextColumnName(header: string[]): string {
  let n = header.length + 1
  while (header.includes(`column_${n}`)) n++
  return `column_${n}`
}

/** Grows a block so that cell (r, c) exists: new rows get default values, new table columns are named column_N and filled with null. */
export function ensureCell(block: BlockData, def: BlockDef | undefined, r: number, c: number) {
  if (block["@entity"] === "table") {
    while (block.header.length <= c) {
      block.header.push(nextColumnName(block.header))
      for (const row of block.rows) row.push(null)
    }
  }
  while (rowCount(block) <= r) insertRow(block, def, rowCount(block))
}

/** Renames a table column, or names a new one when `c` is past the last column. Returns false when the name is taken. */
export function setHeader(block: BlockData, c: number, name: string): boolean {
  if (block["@entity"] !== "table") return false
  const n = name.trim()
  if (!n || block.header.some((h, i) => i !== c && h === n)) return false
  while (block.header.length <= c) {
    block.header.push(nextColumnName(block.header))
    for (const row of block.rows) row.push(null)
  }
  block.header[c] = n
  return true
}

/** Table columns: insert a new empty column at `at` (named column_N, or `name`), filled with null. */
export function insertColumn(block: BlockData, at: number, name?: string, values?: CellValue[]) {
  if (block["@entity"] !== "table") return
  const n = name ?? nextColumnName(block.header)
  block.header.splice(at, 0, n)
  block.rows.forEach((row, i) => row.splice(at, 0, values ? (values[i] ?? null) : null))
}

export function deleteColumn(block: BlockData, c: number) {
  if (block["@entity"] !== "table") return
  block.header.splice(c, 1)
  for (const row of block.rows) row.splice(c, 1)
}

/** A unique copy name for duplicating a column: price_copy, price_copy2 … */
export function copyColumnName(header: string[], name: string): string {
  let n = `${name}_copy`
  for (let i = 2; header.includes(n); i++) n = `${name}_copy${i}`
  return n
}

/** Mutates the (cloned) block in place. Cells beyond the data are created first. */
export function setCell(block: BlockData, def: BlockDef | undefined, r: number, c: number, text: string) {
  ensureCell(block, def, r, c)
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

/** The rectangle a selection covers, clamped to the data. Whole-row and whole-column selections span the block. */
export function selRect(sel: { r: number; c: number; fr?: number; fc?: number; mode?: "cell" | "row" | "col" }, nRows: number, nCols: number) {
  const fr = sel.fr ?? sel.r
  const fc = sel.fc ?? sel.c
  let r1 = Math.min(sel.r, fr)
  let r2 = Math.max(sel.r, fr)
  let c1 = Math.min(sel.c, fc)
  let c2 = Math.max(sel.c, fc)
  if (sel.mode === "row") ((c1 = 0), (c2 = Math.max(0, nCols - 1)))
  if (sel.mode === "col") ((r1 = 0), (r2 = Math.max(0, nRows - 1)))
  return { r1, c1, r2, c2 }
}

/** Moves rows from..to (inclusive) so they sit before row `dest` (an index in the current order). Returns the new index of the first moved row. */
export function moveRows(block: BlockData, from: number, to: number, dest: number): number {
  const arr: unknown[] = block["@entity"] === "table" ? block.rows : block.items
  if (dest >= from && dest <= to + 1) return from
  const n = to - from + 1
  const chunk = arr.splice(from, n)
  const at = dest > to ? dest - n : dest
  arr.splice(at, 0, ...chunk)
  return at
}

/** Moves a table column so it sits before column `dest`. Returns its new index. */
export function moveColumn(block: BlockData, c: number, dest: number): number {
  if (block["@entity"] !== "table" || dest === c || dest === c + 1) return c
  const [name] = block.header.splice(c, 1)
  const at = dest > c ? dest - 1 : dest
  block.header.splice(at, 0, name!)
  for (const row of block.rows) {
    const [v] = row.splice(c, 1)
    row.splice(at, 0, v ?? null)
  }
  return at
}

const kindRank = (v: unknown) => (v === null || v === undefined || v === "" ? 3 : typeof v === "number" ? 0 : typeof v === "boolean" ? 1 : 2)

/** Sorts the rows by one column, ascending or descending. Empty values always come last; the sort is stable and numbers sort as numbers. */
export function sortRows(block: BlockData, c: number, dir: 1 | -1) {
  const key = (item: unknown) => (block["@entity"] === "table" ? (item as CellValue[])[c] : c === 0 ? Object.keys(item as object)[0] : Object.values(item as object)[0])
  const arr: unknown[] = block["@entity"] === "table" ? block.rows : block.items
  const cmp = (a: unknown, b: unknown) => {
    const x = key(a)
    const y = key(b)
    const kx = kindRank(x)
    const ky = kindRank(y)
    if (kx === 3 || ky === 3) return kx === ky ? 0 : kx === 3 ? 1 : -1
    if (typeof x === "number" && typeof y === "number") return (x - y) * dir
    if (typeof x === "boolean" && typeof y === "boolean") return (Number(x) - Number(y)) * dir
    return String(typeof x === "object" ? JSON.stringify(x) : x).localeCompare(String(typeof y === "object" ? JSON.stringify(y) : y), undefined, { numeric: true, sensitivity: "base" }) * dir
  }
  arr.sort(cmp)
}

/** Grows a block to at least n rows (new rows get default values), so the empty rows past the data can be acted on like any other. */
export function padRows(block: BlockData, def: BlockDef | undefined, n: number) {
  while (rowCount(block) < n) insertRow(block, def, rowCount(block))
}
