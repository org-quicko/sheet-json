import type { BlockData, FieldDef } from "@sheet-tools/core"
import { useStore } from "#stores/workspace"
import { blockDefOf } from "#lib/workbook"
import { convertValue } from "../utils/values"

/** Where a field lives: a column of a table or a key of a list, found by name. */
export interface FieldTarget {
  sheet: number
  block: number
  name: string
}

function fieldsOf(file: string, t: FieldTarget): { fields: FieldDef[]; blockName: string; sheetName: string } | null {
  const doc = useStore.getState().docs[file]
  const sheet = doc?.data?.sheets[t.sheet]
  const block = sheet?.blocks[t.block]
  const bd = sheet && block ? blockDefOf(doc?.def, sheet.name, block.name) : undefined
  if (!sheet || !block || !bd) return null
  return { fields: bd.kind === "table" ? bd.columns : bd.items, blockName: block.name, sheetName: sheet.name }
}

/** The schema's description of a field, as currently stored. */
export function readField(file: string, t: FieldTarget): FieldDef | undefined {
  return fieldsOf(file, t)?.fields.find((f) => f.name === t.name)
}

/** Why `draft` cannot be applied, or null. */
export function fieldError(file: string, t: FieldTarget, draft: FieldDef): string | null {
  const name = draft.name.trim()
  if (!name) return "A field needs a name"
  if (fieldsOf(file, t)?.fields.some((f) => f.name === name && f.name !== t.name)) return `A field named “${name}” already exists in this block`
  return null
}

function renameAndConvert(b: BlockData, from: string, to: string, type: FieldDef["type"] | undefined) {
  const convert = (v: unknown) => (type ? convertValue(v as never, type).value : (v as never))
  if (b["@entity"] === "table") {
    const i = b.header.indexOf(from)
    if (i < 0) return
    b.header[i] = to
    if (type) for (const row of b.rows) row[i] = convert(row[i])
    return
  }
  b.items = b.items.map((item) => {
    const key = Object.keys(item)[0]
    return key === from ? { [to]: type ? convert(item[from]) : item[from]! } : item
  })
}

/**
 * Applies everything the field dialog edited in one undo step: the name (in the data and the schema), the type (values are
 * converted where that is unambiguous) and the rules. Returns an error message, or null.
 */
export function applyFieldEdit(file: string, t: FieldTarget, draft: FieldDef): string | null {
  const error = fieldError(file, t, draft)
  if (error) return error
  const before = readField(file, t)
  const found = fieldsOf(file, t)
  if (!found || !before) return "That field no longer exists"
  const next: FieldDef = { ...draft, name: draft.name.trim() }
  const retype = next.type !== before.type ? next.type : undefined
  useStore.getState().mutateBlock(
    file,
    t.sheet,
    t.block,
    (b) => renameAndConvert(b, t.name, next.name, retype),
    (def) => {
      const bd = blockDefOf(def, found.sheetName, found.blockName)
      const fields = bd && (bd.kind === "table" ? bd.columns : bd.items)
      const i = fields?.findIndex((f) => f.name === t.name) ?? -1
      if (fields && i >= 0) fields[i] = next
    },
  )
  return null
}
