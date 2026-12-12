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


/** The schema type of a list item (the value in a list row), if the list is described by a schema. */
export function itemType(block: BlockData, r: number, bdef: BlockDef | undefined): string | undefined {
  if (block["@entity"] !== "list" || bdef?.kind !== "list") return undefined
  const key = Object.keys(block.items[r] ?? {})[0]
  return bdef.items.find((i) => i.name === key)?.type
}
