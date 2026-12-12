import type { FieldDef, FieldType } from "@sheet-tools/core"
import { useStore } from "#stores/workspace"
import { blockDefOf } from "#lib/workbook"
import { convertValue } from "../utils/values"

/** Rules that only make sense for some types: they are dropped when a column changes to a type they do not fit. */
export function dropInapplicableRules(f: FieldDef) {
  if (f.type !== "string") (delete f.pattern, delete f.minLength, delete f.maxLength, delete f.enum)
  if (f.type !== "number" && f.type !== "integer") (delete f.minimum, delete f.maximum, delete f.format)
}

/**
 * Changes the type of a table column: converts the existing values where that is unambiguous (the rest stay as they are and
 * show up as validation problems) and updates the schema in the same undo step.
 */
export function changeColumnType(file: string, sheet: number, block: number, col: number, type: FieldType) {
  const store = useStore.getState()
  const data = store.docs[file]?.data
  const sheetName = data?.sheets[sheet]?.name
  const b = data?.sheets[sheet]?.blocks[block]
  if (!sheetName || !b || b["@entity"] !== "table") return
  const name = b.header[col]
  if (name === undefined) return
  let failed = 0
  let changed = 0
  store.mutateBlock(
    file,
    sheet,
    block,
    (blk) => {
      if (blk["@entity"] !== "table") return
      for (const row of blk.rows) {
        const r = convertValue(row[col], type)
        if (!r.ok) failed++
        else if (r.value !== row[col]) changed++
        row[col] = r.value
      }
    },
    (def) => {
      const bd = blockDefOf(def, sheetName, b.name)
      const f = bd?.kind === "table" ? bd.columns.find((c) => c.name === name) : undefined
      if (!f) return
      f.type = type
      dropInapplicableRules(f)
    },
  )
  store.toast(`“${name}” is now ${type}.${changed ? ` ${changed} value${changed === 1 ? "" : "s"} converted.` : ""}${failed ? ` ${failed} could not be converted and ${failed === 1 ? "is" : "are"} flagged.` : ""}`, failed ? "error" : "info")
}

/** Adds the schema's keys that a list block lacks, with empty values, without marking the file as changed. */
export function populateListKeys(file: string, sheet: number, block: number) {
  const doc = useStore.getState().docs[file]
  const sheetName = doc?.data?.sheets[sheet]?.name
  const b = doc?.data?.sheets[sheet]?.blocks[block]
  if (!doc || !sheetName || !b || b["@entity"] !== "list") return
  const bd = blockDefOf(doc.def, sheetName, b.name)
  if (!bd || bd.kind !== "list") return
  const used = new Set(b.items.map((i) => Object.keys(i)[0]))
  const missing = bd.items.filter((f) => f.name && !used.has(f.name))
  if (!missing.length) return
  useStore.getState().updateDoc(file, (d) => {
    const cur = d.data?.sheets[sheet]?.blocks[block]
    if (!d.data || !cur || cur["@entity"] !== "list") return d
    const next = { ...cur, items: [...cur.items, ...missing.map((f) => ({ [f.name]: null }))] }
    return { ...d, data: { ...d.data, sheets: d.data.sheets.map((sh, si) => (si === sheet ? { ...sh, blocks: sh.blocks.map((x, bi) => (bi === block ? next : x)) } : sh)) } }
  })
}
