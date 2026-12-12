import type { FieldType } from "@sheet-tools/core"
import { useStore, docTitle, parseDoc } from "#stores/workspace"
import { findDef } from "#lib/workbook"
import { convertValue } from "../utils/values"

/**
 * Changes the type of a table column in a data file: converts the existing values where that is unambiguous (the rest stay as they are and
 * show up as validation problems), and updates the linked schema's column too when there is one.
 */
export async function changeColumnType(file: string, sheet: number, block: number, col: number, type: FieldType) {
  const data = useStore.getState().docs[file]?.data
  const sheetName = data?.sheets[sheet]?.name
  const b = data?.sheets[sheet]?.blocks[block]
  if (!data || !sheetName || !b || b["@entity"] !== "table") return
  const name = b.header[col]
  if (name === undefined) return
  let failed = 0
  let changed = 0
  useStore.getState().mutateBlock(file, sheet, block, (blk) => {
    if (blk["@entity"] !== "table") return
    for (const row of blk.rows) {
      const r = convertValue(row[col], type)
      if (!r.ok) failed++
      else if (r.value !== row[col]) changed++
      row[col] = r.value
    }
  })
  // Keep the linked schema in step, so the column is not flagged for a type the user just chose.
  let note = ""
  const found = findDef(useStore.getState().schemas, data)
  if (found) {
    if (!useStore.getState().docs[found.file]) {
      try {
        const sdoc = parseDoc(found.file, await useStore.getState().platform!.readFile(found.file))
        useStore.setState((s) => ({ docs: { ...s.docs, [found.file]: sdoc } }))
      } catch {
        /* schema unreadable: only the data changes */
      }
    }
    if (useStore.getState().docs[found.file]?.def) {
      useStore.getState().mutateSchema(found.file, (def) => {
        const bd = def.sheets.find((s) => s.name === sheetName)?.blocks.find((x) => x.name === b.name)
        if (bd?.kind !== "table") return
        let f = bd.columns.find((c) => c.name === name)
        if (!f) bd.columns.push((f = { name, type }))
        f.type = type
        // Drop constraints that do not apply to the new type.
        if (type !== "string") (delete f.pattern, delete f.minLength, delete f.maxLength, delete f.enum)
        if (type !== "number" && type !== "integer") (delete f.minimum, delete f.maximum, delete f.format)
      })
      const updated = useStore.getState().docs[found.file]!.def!
      useStore.setState((s) => ({ schemas: { ...s.schemas, [found.file]: updated } }))
      note = ` ${docTitle(found.file)} was updated too (unsaved).`
    }
  }
  useStore.getState().toast(`“${name}” is now ${type}.${changed ? ` ${changed} value${changed === 1 ? "" : "s"} converted.` : ""}${failed ? ` ${failed} could not be converted and ${failed === 1 ? "is" : "are"} flagged.` : ""}${note}`, failed ? "error" : "info")
}

/**
 * Keeps the linked schema in step with a data block: columns (tables) or keys (lists) that exist in the data but not in the schema are added
 * to it (unsaved). `rename` carries a column or key rename, so the schema entry is renamed instead of a second one being added.
 */
export async function syncSchema(file: string, sheet: number, block: number, rename?: { from: string; to: string }) {
  const data = useStore.getState().docs[file]?.data
  const sheetName = data?.sheets[sheet]?.name
  const b = data?.sheets[sheet]?.blocks[block]
  if (!data || !sheetName || !b) return
  const found = findDef(useStore.getState().schemas, data)
  if (!found) return
  const names = b["@entity"] === "table" ? b.header : b.items.map((i) => Object.keys(i)[0] ?? "")
  const typeOf = (i: number): FieldType => {
    const vals = b["@entity"] === "table" ? b.rows.map((r) => r[i]) : [Object.values(b.items[i] ?? {})[0]]
    const v = vals.find((x) => x !== null && x !== undefined && x !== "")
    if (typeof v === "number") return Number.isInteger(v) ? "integer" : "number"
    if (typeof v === "boolean") return "boolean"
    if (Array.isArray(v)) return "array"
    if (v && typeof v === "object") return "object"
    return "string"
  }
  const missing = (fields: { name: string }[] | undefined) => !!fields && names.some((n) => n && !fields.some((f) => f.name === n))
  const renamed = (fields: { name: string }[] | undefined) =>
    !!rename && !!fields && fields.some((f) => f.name === rename.from) && !fields.some((f) => f.name === rename.to) && !names.includes(rename.from)
  const known = useStore.getState().docs[found.file]?.def ?? useStore.getState().schemas[found.file]
  const kb = known?.sheets.find((x) => x.name === sheetName)?.blocks.find((x) => x.name === b.name)
  const kfields = kb && (kb.kind === "table" ? kb.columns : kb.items)
  if (!kfields || (!missing(kfields) && !renamed(kfields))) return
  if (!useStore.getState().docs[found.file]) {
    try {
      const sdoc = parseDoc(found.file, await useStore.getState().platform!.readFile(found.file))
      useStore.setState((s) => ({ docs: { ...s.docs, [found.file]: sdoc } }))
    } catch {
      return
    }
  }
  if (!useStore.getState().docs[found.file]?.def) return
  const added: string[] = []
  useStore.getState().mutateSchema(found.file, (def) => {
    const bd = def.sheets.find((x) => x.name === sheetName)?.blocks.find((x) => x.name === b.name)
    if (!bd) return
    const fields = bd.kind === "table" ? bd.columns : bd.items
    if (rename && renamed(fields)) fields.find((f) => f.name === rename.from)!.name = rename.to
    names.forEach((n, i) => {
      if (n && !fields.some((f) => f.name === n)) {
        fields.push({ name: n, type: typeOf(i) })
        added.push(n)
      }
    })
  })
  useStore.setState((s) => ({ schemas: { ...s.schemas, [found.file]: useStore.getState().docs[found.file]!.def! } }))
  if (added.length) useStore.getState().toast(`Added ${added.map((n) => `“${n}”`).join(", ")} to ${docTitle(found.file)} (unsaved)`, "info")
}

/** Adds the schema's keys that a list block lacks, with empty values, without marking the file as changed. */
export function populateListKeys(file: string, sheet: number, block: number) {
  const data = useStore.getState().docs[file]?.data
  const sheetName = data?.sheets[sheet]?.name
  const b = data?.sheets[sheet]?.blocks[block]
  if (!data || !sheetName || !b || b["@entity"] !== "list") return
  const found = findDef(useStore.getState().schemas, data)
  const bd = found?.def.sheets.find((x) => x.name === sheetName)?.blocks.find((x) => x.name === b.name)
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
