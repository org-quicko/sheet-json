/**
 * Keeps a data workbook and its schema definition in step. In the data-first model the data is what the user edits and the
 * schema follows it: sheets, blocks, columns and keys that exist in the data exist in the schema, in the same order, and
 * rules (type, required, enum, ...) stay attached to a field by its name.
 */
import type { BlockData, CellValue, WorkbookData } from "./data"
import type { BlockDef, FieldDef, WorkbookDef } from "./model"
import { inferFieldType } from "./schema"

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Fields of a block in data order. A field the schema already knows keeps its rules; a new one gets a type inferred from its values. */
function fieldsFor(known: FieldDef[] | undefined, names: string[], valuesAt: (i: number) => unknown[]): FieldDef[] {
  return names.map((name, i) => known?.find((f) => f.name === name) ?? { name, ...inferFieldType(valuesAt(i)) })
}

function blockDefFor(b: BlockData, known: BlockDef | undefined): BlockDef {
  if (b["@entity"] === "table") {
    const k = known?.kind === "table" ? known : undefined
    return { ...(k?.description ? { description: k.description } : {}), kind: "table", name: b.name, columns: fieldsFor(k?.columns, b.header, (i) => b.rows.map((r) => r[i])) }
  }
  const keys = b.items.map((item) => Object.keys(item)[0] ?? "").filter(Boolean)
  const k = known?.kind === "list" ? known : undefined
  return {
    ...(k?.description ? { description: k.description } : {}),
    kind: "list",
    name: b.name,
    items: fieldsFor(k?.items, keys, (i) => [b.items[i]?.[keys[i]!]]),
  }
}

/**
 * The schema that describes `data`: structure and order come from the data, rules come from `def`. Returns `def` itself when nothing
 * changed, so callers can tell by identity.
 */
export function reconcileDef(def: WorkbookDef, data: WorkbookData): WorkbookDef {
  const next: WorkbookDef = {
    ...def,
    name: data.name,
    sheets: data.sheets.map((s) => {
      const known = def.sheets.find((x) => x.name === s.name)
      return {
        ...(known?.description ? { description: known.description } : {}),
        name: s.name,
        blocks: s.blocks.map((b) => blockDefFor(b, known?.blocks.find((x) => x.name === b.name))),
      }
    }),
  }
  return same(next, def) ? def : next
}

/**
 * Adds what the schema describes and the data lacks: sheets, blocks, table columns (empty cells) and list keys (null values).
 * Existing rows and values are untouched. Returns `data` itself when nothing was missing.
 */
export function ensureStructure(data: WorkbookData, def: WorkbookDef): WorkbookData {
  let changed = false
  const sheets = [...data.sheets]
  for (const sd of def.sheets) {
    let si = sheets.findIndex((s) => s.name === sd.name)
    if (si < 0) {
      sheets.push({ "@entity": "sheet", name: sd.name, blocks: [] })
      si = sheets.length - 1
      changed = true
    }
    const blocks = [...sheets[si]!.blocks]
    for (const bd of sd.blocks) {
      const bi = blocks.findIndex((b) => b.name === bd.name)
      if (bi < 0) {
        blocks.push(
          bd.kind === "table"
            ? { "@entity": "table", name: bd.name, header: bd.columns.map((c) => c.name), rows: [] }
            : { "@entity": "list", name: bd.name, items: bd.items.map((f) => ({ [f.name]: null as CellValue })) },
        )
        changed = true
        continue
      }
      const b = blocks[bi]!
      if (b["@entity"] === "table" && bd.kind === "table") {
        const missing = bd.columns.map((c) => c.name).filter((n) => !b.header.includes(n))
        if (missing.length) {
          blocks[bi] = { ...b, header: [...b.header, ...missing], rows: b.rows.map((r) => [...r, ...missing.map(() => null)]) }
          changed = true
        }
      } else if (b["@entity"] === "list" && bd.kind === "list") {
        const used = new Set(b.items.map((i) => Object.keys(i)[0]))
        const missing = bd.items.filter((f) => f.name && !used.has(f.name))
        if (missing.length) {
          blocks[bi] = { ...b, items: [...b.items, ...missing.map((f) => ({ [f.name]: null as CellValue }))] }
          changed = true
        }
      }
    }
    sheets[si] = { ...sheets[si]!, blocks }
  }
  return changed ? { ...data, sheets } : data
}
