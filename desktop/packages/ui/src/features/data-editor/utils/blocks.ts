import { displayValue, cellValue } from "./values"
import type { BlockData, BlockDef, CellValue, FieldDef } from "@sheet-tools/core"
import { coerceInput, gridCols, listRule, rowCount } from "./values"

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
    block.rows.splice(at, 0, cols.map((c) => (c.rule?.required ? defaultFor(c.rule) : null)))
  } else {
    const used = new Set(block.items.map((i) => Object.keys(i)[0]))
    const free = def?.kind === "list" ? def.items.find((i) => !used.has(i.name)) : undefined
    let key = free?.name ?? "key"
    for (let n = 2; !free && used.has(key); n++) key = `key_${n}`
    block.items.splice(at, 0, { [key]: free?.required ? defaultFor(free) : null })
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

