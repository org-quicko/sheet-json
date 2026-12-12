import type { BlockData, BlockDef, CellValue, FieldDef, FieldType } from "@sheet-tools/core"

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
  if (trimmed === "") return rule.required ? "" : null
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

/** The rule of a list key. List values may always be null, so the rule is never "required". */
export function listRule(def: BlockDef | undefined, key: string): FieldDef | undefined {
  const rule = def?.kind === "list" ? def.items.find((i) => i.name === key) : undefined
  return rule && { ...rule, required: undefined }
}

export { convertValue } from "@sheet-tools/core"

/** The schema type of a list item (the value in a list row), if the list is described by a schema. */
export function itemType(block: BlockData, r: number, bdef: BlockDef | undefined): string | undefined {
  if (block["@entity"] !== "list" || bdef?.kind !== "list") return undefined
  const key = Object.keys(block.items[r] ?? {})[0]
  return bdef.items.find((i) => i.name === key)?.type
}
