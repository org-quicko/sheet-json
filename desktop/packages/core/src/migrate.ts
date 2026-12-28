/**
 * Model changes with their effect on data. A model (schema) is the source of truth; every change to it is a `ModelOp`, and
 * `applyOp` returns the changed model together with the data migrated to match, so renames and type changes carry the
 * values along instead of dropping them. `previewOp` reports what an op would do to a data file before anything is written.
 */
import type { BlockData, CellValue, WorkbookData } from "./data"
import type { BlockDef, FieldDef, FieldType, WorkbookDef } from "./model"
import { ensureStructure } from "./sync"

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

export type ModelOp =
  | { t: "addSheet"; name: string }
  | { t: "renameSheet"; sheet: string; to: string }
  | { t: "removeSheet"; sheet: string }
  | { t: "addBlock"; sheet: string; kind: "table" | "list"; name: string }
  | { t: "renameBlock"; sheet: string; block: string; to: string }
  | { t: "removeBlock"; sheet: string; block: string }
  | { t: "addField"; sheet: string; block: string; field: FieldDef }
  | { t: "updateField"; sheet: string; block: string; field: string; patch: Partial<FieldDef> }
  | { t: "removeField"; sheet: string; block: string; field: string }

/** What an op does to the values of one data file. */
export interface Impact {
  /** Values moved to a new name or converted to a new type. */
  carried: number
  /** Values that are deleted (a removed field, block or sheet with something in it). */
  lost: number
  /** Values that could not be converted to a new type; they stay as they are and show as problems. */
  unconverted: number
}

export const noImpact = (): Impact => ({ carried: 0, lost: 0, unconverted: 0 })
export const hasImpact = (i: Impact) => i.carried + i.lost + i.unconverted > 0

const fieldsOf = (b: BlockDef): FieldDef[] => (b.kind === "table" ? b.columns : b.items)
const filled = (v: unknown) => v !== null && v !== undefined && v !== ""

function find(def: WorkbookDef, sheet: string, block?: string) {
  const s = def.sheets.find((x) => x.name === sheet)
  if (!s) throw new Error(`There is no sheet "${sheet}".`)
  if (block === undefined) return { s }
  const b = s.blocks.find((x) => x.name === block)
  if (!b) throw new Error(`There is no block "${block}" in "${sheet}".`)
  return { s, b }
}

/** Why an op cannot be applied to a model (a name that is missing, empty or already taken), or null. */
export function opError(def: WorkbookDef, op: ModelOp): string | null {
  const bad = (n: string) => !n.trim()
  try {
    switch (op.t) {
      case "addSheet":
        if (bad(op.name)) return "A sheet needs a name."
        return def.sheets.some((s) => s.name === op.name) ? `A sheet named "${op.name}" already exists.` : null
      case "renameSheet":
        find(def, op.sheet)
        if (bad(op.to)) return "A sheet needs a name."
        return op.to !== op.sheet && def.sheets.some((s) => s.name === op.to) ? `A sheet named "${op.to}" already exists.` : null
      case "removeSheet":
        find(def, op.sheet)
        return null
      case "addBlock":
        if (bad(op.name)) return "A block needs a name."
        return find(def, op.sheet).s.blocks.some((b) => b.name === op.name) ? `A block named "${op.name}" already exists in "${op.sheet}".` : null
      case "renameBlock":
        find(def, op.sheet, op.block)
        if (bad(op.to)) return "A block needs a name."
        return op.to !== op.block && find(def, op.sheet).s.blocks.some((b) => b.name === op.to) ? `A block named "${op.to}" already exists in "${op.sheet}".` : null
      case "removeBlock":
        find(def, op.sheet, op.block)
        return null
      case "addField": {
        const fields = fieldsOf(find(def, op.sheet, op.block).b!)
        if (bad(op.field.name)) return "A field needs a name."
        return fields.some((f) => f.name === op.field.name) ? `A field named "${op.field.name}" already exists.` : null
      }
      case "updateField": {
        const fields = fieldsOf(find(def, op.sheet, op.block).b!)
        if (!fields.some((f) => f.name === op.field)) return `There is no field "${op.field}".`
        const to = op.patch.name
        if (to !== undefined && bad(to)) return "A field needs a name."
        return to !== undefined && to !== op.field && fields.some((f) => f.name === to) ? `A field named "${to}" already exists.` : null
      }
      case "removeField":
        return fieldsOf(find(def, op.sheet, op.block).b!).some((f) => f.name === op.field) ? null : `There is no field "${op.field}".`
    }
  } catch (e) {
    return (e as Error).message
  }
}

function modelAfter(def: WorkbookDef, op: ModelOp): WorkbookDef {
  const next = structuredClone(def)
  const sheet = (n: string) => next.sheets.find((s) => s.name === n)!
  const block = (s: string, b: string) => sheet(s).blocks.find((x) => x.name === b)!
  switch (op.t) {
    case "addSheet":
      next.sheets.push({ name: op.name, blocks: [] })
      break
    case "renameSheet":
      sheet(op.sheet).name = op.to
      break
    case "removeSheet":
      next.sheets = next.sheets.filter((s) => s.name !== op.sheet)
      break
    case "addBlock":
      sheet(op.sheet).blocks.push(op.kind === "table" ? { kind: "table", name: op.name, columns: [] } : { kind: "list", name: op.name, items: [] })
      break
    case "renameBlock":
      block(op.sheet, op.block).name = op.to
      break
    case "removeBlock":
      sheet(op.sheet).blocks = sheet(op.sheet).blocks.filter((b) => b.name !== op.block)
      break
    case "addField":
      fieldsOf(block(op.sheet, op.block)).push(op.field)
      break
    case "updateField": {
      const fields = fieldsOf(block(op.sheet, op.block))
      const i = fields.findIndex((f) => f.name === op.field)
      // `undefined` in a patch clears the rule.
      const merged = { ...fields[i]!, ...op.patch }
      // Only an object has properties.
      if (merged.type !== "object") delete merged.properties
      if (!merged.properties) delete merged.additionalProperties
      if (merged.type !== "array") delete merged.items
      fields[i] = Object.fromEntries(Object.entries(merged).filter(([, v]) => v !== undefined && v !== "")) as unknown as FieldDef
      break
    }
    case "removeField": {
      const b = block(op.sheet, op.block)
      if (b.kind === "table") b.columns = b.columns.filter((f) => f.name !== op.field)
      else b.items = b.items.filter((f) => f.name !== op.field)
      break
    }
  }
  return next
}

function countBlock(b: BlockData): number {
  return b["@entity"] === "table" ? b.rows.flat().filter(filled).length : b.items.reduce((n, item) => n + Object.values(item).filter(filled).length, 0)
}

/** Migrates the data of one block for a field-level op. */
function migrateBlock(b: BlockData, op: Extract<ModelOp, { t: "updateField" | "removeField" }>, impact: Impact): BlockData {
  const to = op.t === "updateField" ? op.patch.name ?? op.field : op.field
  const type: FieldType | undefined = op.t === "updateField" ? op.patch.type : undefined
  const convert = (v: CellValue | undefined): CellValue => {
    if (!type || !filled(v)) return v ?? null
    const r = convertValue(v, type)
    r.ok ? (r.value !== v && impact.carried++) : impact.unconverted++
    return r.value
  }
  if (b["@entity"] === "table") {
    const i = b.header.indexOf(op.field)
    if (i < 0) return b
    if (op.t === "removeField") {
      for (const row of b.rows) if (filled(row[i])) impact.lost++
      return { ...b, header: b.header.filter((_, k) => k !== i), rows: b.rows.map((row) => row.filter((_, k) => k !== i)) }
    }
    if (to !== op.field) impact.carried += b.rows.filter((row) => filled(row[i])).length
    return { ...b, header: b.header.map((h, k) => (k === i ? to : h)), rows: b.rows.map((row) => row.map((v, k) => (k === i ? convert(v) : v))) }
  }
  if (op.t === "removeField") {
    for (const item of b.items) if (op.field in item && filled(item[op.field])) impact.lost++
    return { ...b, items: b.items.filter((item) => !(op.field in item)) }
  }
  return {
    ...b,
    items: b.items.map((item) => {
      if (!(op.field in item)) return item
      if (to !== op.field && filled(item[op.field])) impact.carried++
      return { [to]: convert(item[op.field]) }
    }),
  }
}

/** The data after an op, and what the op did to it. The model is not needed to migrate data, only to know what an op meant. */
export function migrateData(data: WorkbookData, op: ModelOp): { data: WorkbookData; impact: Impact } {
  const impact = noImpact()
  const sheets = (fn: (s: WorkbookData["sheets"][number]) => WorkbookData["sheets"][number] | null) => ({ ...data, sheets: data.sheets.flatMap((s) => fn(s) ?? []) })
  switch (op.t) {
    case "addSheet":
    case "addBlock":
    case "addField":
      // new structure is added by ensureStructure once the new model is known
      return { data, impact }
    case "renameSheet":
      return { data: sheets((s) => (s.name === op.sheet ? { ...s, name: op.to } : s)), impact }
    case "removeSheet":
      return {
        data: sheets((s) => {
          if (s.name !== op.sheet) return s
          impact.lost += s.blocks.reduce((n, b) => n + countBlock(b), 0)
          return null
        }),
        impact,
      }
    case "renameBlock":
      return { data: sheets((s) => (s.name === op.sheet ? { ...s, blocks: s.blocks.map((b) => (b.name === op.block ? { ...b, name: op.to } : b)) } : s)), impact }
    case "removeBlock":
      return {
        data: sheets((s) =>
          s.name === op.sheet
            ? {
                ...s,
                blocks: s.blocks.filter((b) => {
                  if (b.name !== op.block) return true
                  impact.lost += countBlock(b)
                  return false
                }),
              }
            : s,
        ),
        impact,
      }
    case "updateField":
    case "removeField":
      return { data: sheets((s) => (s.name === op.sheet ? { ...s, blocks: s.blocks.map((b) => (b.name === op.block ? migrateBlock(b, op, impact) : b)) } : s)), impact }
  }
}

/** The model and every data instance after an op. Throws a readable error if the op does not apply to the model. */
export function applyOp(def: WorkbookDef, datas: WorkbookData[], op: ModelOp): { def: WorkbookDef; datas: WorkbookData[]; impacts: Impact[] } {
  const error = opError(def, op)
  if (error) throw new Error(error)
  const next = modelAfter(def, op)
  const migrated = datas.map((d) => migrateData(d, op))
  return { def: next, datas: migrated.map((m) => ensureStructure(m.data, next)), impacts: migrated.map((m) => m.impact) }
}

/** A sentence for an op, for confirmation dialogs and the change log. */
export function describeOp(op: ModelOp): string {
  switch (op.t) {
    case "addSheet": return `Add sheet “${op.name}”`
    case "renameSheet": return `Rename sheet “${op.sheet}” to “${op.to}”`
    case "removeSheet": return `Remove sheet “${op.sheet}”`
    case "addBlock": return `Add ${op.kind} “${op.name}” to “${op.sheet}”`
    case "renameBlock": return `Rename “${op.block}” to “${op.to}”`
    case "removeBlock": return `Remove “${op.block}” from “${op.sheet}”`
    case "addField": return `Add field “${op.field.name}” to “${op.block}”`
    case "removeField": return `Remove field “${op.field}” from “${op.block}”`
    case "updateField": {
      const p = op.patch
      if (p.name !== undefined && p.name !== op.field) return `Rename field “${op.field}” to “${p.name}”`
      if (p.type !== undefined) return `Change “${op.field}” to ${p.type}`
      return `Change the rules of “${op.field}”`
    }
  }
}
