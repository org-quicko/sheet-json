import type { FieldDef, WorkbookDef } from "./model"
import type { BlockData, WorkbookData } from "./data"

export interface CellIssue {
  sheet: string
  block: string
  /** table: row index; list: item index */
  row: number
  /** table: column index; list: 1 (value column) */
  col: number
  /** list: key; table: column name */
  field?: string
  message: string
  severity: "error" | "warning"
}

type Rule = Pick<FieldDef, "type" | "required" | "minLength" | "maxLength" | "minimum" | "maximum" | "enum" | "pattern" | "properties" | "additionalProperties" | "items">

/** Returns an error message for a single value, or null when it is valid. */
export function checkValue(value: unknown, rule: Rule): string | null {
  if (value === null || value === undefined || value === "") {
    return rule.required ? "Value is required" : null
  }
  const s = typeof value === "object" ? JSON.stringify(value) : String(value)
  let ok = false
  switch (rule.type) {
    case "string":
      ok = true
      break
    case "number":
      ok = s.trim() !== "" && Number.isFinite(Number(s))
      break
    case "integer":
      ok = s.trim() !== "" && Number.isInteger(Number(s))
      break
    case "boolean":
      ok = typeof value === "boolean" || s.toLowerCase() === "true" || s.toLowerCase() === "false"
      break
    case "object":
      ok = typeof value === "object" ? !Array.isArray(value) : isJson(s, (j) => typeof j === "object" && j !== null && !Array.isArray(j))
      break
    case "array":
      ok = Array.isArray(value) || isJson(s, Array.isArray)
      break
  }
  if (!ok) return `Expected ${rule.type}, got ${typeof value}`
  if (rule.type === "object" && rule.properties) return checkProperties(typeof value === "object" ? value : JSON.parse(s), rule.properties, rule.additionalProperties)
  if (rule.type === "array" && rule.items) {
    for (const [i, item] of ((Array.isArray(value) ? value : JSON.parse(s)) as unknown[]).entries()) {
      const message = checkKey(item, rule.items)
      if (message) return `Item ${i + 1}: ${message}`
    }
  }
  if (rule.type === "string") {
    if (rule.minLength !== undefined && s.length < rule.minLength) return `Minimum length is ${rule.minLength}`
    if (rule.maxLength !== undefined && s.length > rule.maxLength) return `Maximum length is ${rule.maxLength}`
  }
  if (rule.type === "number" || rule.type === "integer") {
    const n = Number(s)
    if (rule.minimum !== undefined && n < rule.minimum) return `Minimum value is ${rule.minimum}`
    if (rule.maximum !== undefined && n > rule.maximum) return `Maximum value is ${rule.maximum}`
  }
  if (rule.enum?.length && !rule.enum.includes(s)) return `Must be one of: ${rule.enum.join(", ")}`
  if (rule.pattern) {
    try {
      if (!new RegExp(rule.pattern).test(s)) return `Does not match pattern ${rule.pattern}`
    } catch {
      /* invalid pattern in schema: ignore */
    }
  }
  return null
}

/** Checks the keys of an object value against the properties of its field. Returns the first problem, with the key path. */
function checkProperties(value: object, properties: FieldDef[], others = false): string | null {
  const record = value as Record<string, unknown>
  for (const key of others ? [] : Object.keys(record)) {
    if (!properties.some((p) => p.name === key)) return `Unknown key "${key}"`
  }
  for (const p of properties) {
    const message = checkKey(Object.hasOwn(record, p.name) ? record[p.name] : undefined, p)
    if (message) return `${p.name}: ${message}`
  }
  return null
}

/** Checks the value of an object key or an array item. It is JSON, not the text of a cell, so its type must be exact: "2" is not an integer. */
function checkKey(value: unknown, p: FieldDef): string | null {
  if (value === undefined) return p.required ? "Value is required" : null
  if (value === null) return (p.nullable ?? !p.required) ? null : p.required ? "Value is required" : "Value cannot be null"
  const type = Array.isArray(value) ? "array" : typeof value
  if (p.type === "integer" ? !Number.isInteger(value) : type !== p.type) return `Expected ${p.type}, got ${type}`
  return checkValue(value, p)
}

function isJson(s: string, pred: (j: unknown) => boolean): boolean {
  try {
    return pred(JSON.parse(s))
  } catch {
    return false
  }
}

export function validateBlock(sheetName: string, data: BlockData, def: WorkbookDef): CellIssue[] {
  const issues: CellIssue[] = []
  const sheetDef = def.sheets.find((s) => s.name === sheetName)
  const blockDef = sheetDef?.blocks.find((b) => b.name === data.name)
  if (!sheetDef || !blockDef) {
    issues.push({ sheet: sheetName, block: data.name, row: -1, col: -1, message: "Not defined in the schema", severity: "warning" })
    return issues
  }
  if (data["@entity"] === "table" && blockDef.kind === "table") {
    const { columns } = blockDef
    if (data.header.length !== columns.length || data.header.some((h, i) => h !== columns[i]?.name)) {
      issues.push({ sheet: sheetName, block: data.name, row: -1, col: -1, message: "Header does not match the schema columns", severity: "error" })
    }
    // A cell is judged by the column with the name in its header, wherever the schema puts it. A name the schema lacks has no rule.
    const rules = data.header.map((h, i) => (columns[i]?.name === h ? columns[i] : columns.find((c) => c.name === h)))
    const n = rules.length
    data.rows.forEach((row, r) => {
      if (!Array.isArray(row)) {
        issues.push({ sheet: sheetName, block: data.name, row: r, col: 0, message: "Row is not an array", severity: "error" })
        return
      }
      if (row.length !== n) {
        issues.push({ sheet: sheetName, block: data.name, row: r, col: 0, message: `Expected ${n} cells, found ${row.length}`, severity: "error" })
      }
      for (let c = 0; c < Math.min(n, row.length); c++) {
        const col = rules[c]
        if (!col) continue
        const message = checkValue(row[c], col)
        if (message) issues.push({ sheet: sheetName, block: data.name, row: r, col: c, field: col.name, message, severity: "error" })
      }
    })
  } else if (data["@entity"] === "list" && blockDef.kind === "list") {
    data.items.forEach((item, i) => {
      for (const [key, value] of Object.entries(item ?? {})) {
        const rule = blockDef.items.find((f) => f.name === key)
        if (!rule) {
          issues.push({ sheet: sheetName, block: data.name, row: i, col: 1, field: key, message: `Unknown key "${key}"`, severity: "error" })
          continue
        }
        // List values may always be null: a key says what a value is when there is one.
        const message = checkValue(value, { ...rule, required: false })
        if (message) issues.push({ sheet: sheetName, block: data.name, row: i, col: 1, field: key, message, severity: "error" })
      }
    })
  } else {
    issues.push({ sheet: sheetName, block: data.name, row: -1, col: -1, message: `Block type differs from schema (${blockDef.kind})`, severity: "error" })
  }
  return issues
}

export function validateWorkbook(data: WorkbookData, def: WorkbookDef): CellIssue[] {
  const issues: CellIssue[] = []
  if (data.name !== def.name) {
    issues.push({ sheet: "", block: "", row: -1, col: -1, message: `Workbook name "${data.name}" differs from schema "${def.name}"`, severity: "warning" })
  }
  for (const sheet of data.sheets) {
    for (const block of sheet.blocks) for (const issue of validateBlock(sheet.name, block, def)) issues.push(issue)
  }
  return issues
}
