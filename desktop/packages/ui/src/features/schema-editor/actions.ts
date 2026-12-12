import { newField, type BlockDef, type FieldDef, type WorkbookDef } from "@sheet-tools/core"
import { useStore } from "#stores/workspace"

function fieldsOf(b: BlockDef): FieldDef[] {
  return b.kind === "table" ? b.columns : b.items
}

export function addField(file: string) {
  const doc = useStore.getState().docs[file]
  if (!doc?.def) return
  const { sheet, block } = doc.sel
  let newIndex = 0
  useStore.getState().mutateSchema(file, (def) => {
    const b = def.sheets[sheet]?.blocks[block]
    if (!b) return
    const fields = fieldsOf(b)
    let n = fields.length + 1
    while (fields.some((f) => f.name === `field_${n}`)) n++
    newIndex = Math.min(doc.sel.field + 1, fields.length)
    fields.splice(newIndex, 0, newField(`field_${n}`))
  })
  useStore.getState().setSel(file, { field: newIndex })
}

export function duplicateField(file: string) {
  const doc = useStore.getState().docs[file]
  if (!doc?.def) return
  const { sheet, block, field } = doc.sel
  useStore.getState().mutateSchema(file, (def) => {
    const b = def.sheets[sheet]?.blocks[block]
    if (!b) return
    const fields = fieldsOf(b)
    const src = fields[field]
    if (!src) return
    let name = `${src.name}_copy`
    for (let n = 2; fields.some((f) => f.name === name); n++) name = `${src.name}_copy${n}`
    fields.splice(field + 1, 0, { ...structuredClone(src), name })
  })
  useStore.getState().setSel(file, { field: field + 1 })
}

export function moveField(file: string, dir: -1 | 1) {
  const doc = useStore.getState().docs[file]
  if (!doc?.def) return
  const { sheet, block, field } = doc.sel
  const target = field + dir
  const b = doc.def.sheets[sheet]?.blocks[block]
  if (!b || target < 0 || target >= fieldsOf(b).length) return
  useStore.getState().mutateSchema(file, (def) => {
    const fields = fieldsOf(def.sheets[sheet]!.blocks[block]!)
    const [moved] = fields.splice(field, 1)
    fields.splice(target, 0, moved!)
  })
  useStore.getState().setSel(file, { field: target })
}

export function deleteField(file: string) {
  const doc = useStore.getState().docs[file]
  if (!doc?.def) return
  const { sheet, block, field } = doc.sel
  useStore.getState().mutateSchema(file, (def) => {
    const b = def.sheets[sheet]?.blocks[block]
    if (b) fieldsOf(b).splice(field, 1)
  })
  const b = doc.def.sheets[sheet]?.blocks[block]
  if (b) useStore.getState().setSel(file, { field: Math.max(0, Math.min(field, fieldsOf(b).length - 2)) })
}

export type SchemaNameKind = "workbook" | "sheet" | "block"

/** Why a name is not allowed, or null. `at` is the node being renamed (its own name is fine). */
export function schemaNameError(def: WorkbookDef, kind: SchemaNameKind, name: string, at?: { sheet?: number; block?: number }): string | null {
  const n = name.trim()
  if (!n) return "A name is required"
  if (kind === "sheet" && def.sheets.some((s, i) => s.name === n && i !== at?.sheet)) return `A sheet named "${n}" already exists`
  if (kind === "block") {
    const sheet = def.sheets[at?.sheet ?? 0]
    if (sheet?.blocks.some((b, i) => b.name === n && i !== at?.block)) return `"${n}" already exists in this sheet`
  }
  return null
}

function uniqueName(prefix: string, taken: string[], start: number) {
  let n = start
  while (taken.includes(`${prefix}_${n}`)) n++
  return `${prefix}_${n}`
}

/** Adds a sheet after the given one (default: at the end) and returns its index. */
export function addSheet(file: string, after?: number): number {
  const doc = useStore.getState().docs[file]
  if (!doc?.def) return -1
  const idx = after === undefined ? doc.def.sheets.length : after + 1
  const name = uniqueName("sheet", doc.def.sheets.map((s) => s.name), doc.def.sheets.length + 1)
  useStore.getState().mutateSchema(file, (def) => {
    def.sheets.splice(idx, 0, { name, blocks: [{ kind: "table", name: "table_1", columns: [newField("column_1")] }] })
  })
  useStore.getState().setSel(file, { sheet: idx, block: 0, field: 0 })
  return idx
}

/** Adds a table or list to a sheet (default: the selected one) and returns where it went. */
export function addBlock(file: string, kind: "table" | "list", sheetIdx?: number): { sheet: number; block: number } | null {
  const doc = useStore.getState().docs[file]
  if (!doc?.def) return null
  const si = sheetIdx ?? doc.sel.sheet
  const sheet = doc.def.sheets[si]
  if (!sheet) return null
  const name = uniqueName(kind, sheet.blocks.map((b) => b.name), sheet.blocks.length + 1)
  const idx = sheet.blocks.length
  useStore.getState().mutateSchema(file, (def) => {
    def.sheets[si]!.blocks.push(kind === "table" ? { kind: "table", name, columns: [newField("column_1")] } : { kind: "list", name, items: [newField("key_1")] })
  })
  useStore.getState().setSel(file, { sheet: si, block: idx, field: 0 })
  return { sheet: si, block: idx }
}

export function renameWorkbook(file: string, name: string) {
  const n = name.trim()
  if (n) useStore.getState().mutateSchema(file, (def) => void (def.name = n))
}

export function renameSheet(file: string, si: number, name: string): boolean {
  const doc = useStore.getState().docs[file]
  if (!doc?.def || schemaNameError(doc.def, "sheet", name, { sheet: si })) return false
  useStore.getState().mutateSchema(file, (def) => void (def.sheets[si]!.name = name.trim()))
  return true
}

export function renameBlock(file: string, si: number, bi: number, name: string): boolean {
  const doc = useStore.getState().docs[file]
  if (!doc?.def || schemaNameError(doc.def, "block", name, { sheet: si, block: bi })) return false
  useStore.getState().mutateSchema(file, (def) => void (def.sheets[si]!.blocks[bi]!.name = name.trim()))
  return true
}

export function duplicateSheet(file: string, si: number): number {
  const doc = useStore.getState().docs[file]
  const src = doc?.def?.sheets[si]
  if (!doc?.def || !src) return -1
  const taken = doc.def.sheets.map((s) => s.name)
  let name = `${src.name}_copy`
  for (let n = 2; taken.includes(name); n++) name = `${src.name}_copy${n}`
  useStore.getState().mutateSchema(file, (def) => void def.sheets.splice(si + 1, 0, { ...structuredClone(src), name }))
  useStore.getState().setSel(file, { sheet: si + 1, block: 0, field: 0 })
  return si + 1
}

export function duplicateBlock(file: string, si: number, bi: number): number {
  const doc = useStore.getState().docs[file]
  const src = doc?.def?.sheets[si]?.blocks[bi]
  if (!doc?.def || !src) return -1
  const taken = doc.def.sheets[si]!.blocks.map((b) => b.name)
  let name = `${src.name}_copy`
  for (let n = 2; taken.includes(name); n++) name = `${src.name}_copy${n}`
  useStore.getState().mutateSchema(file, (def) => void def.sheets[si]!.blocks.splice(bi + 1, 0, { ...structuredClone(src), name }))
  useStore.getState().setSel(file, { sheet: si, block: bi + 1, field: 0 })
  return bi + 1
}

export function deleteBlock(file: string, si?: number, bi?: number) {
  const doc = useStore.getState().docs[file]
  if (!doc?.def) return
  const sheet = si ?? doc.sel.sheet
  const block = bi ?? doc.sel.block
  useStore.getState().mutateSchema(file, (def) => {
    def.sheets[sheet]?.blocks.splice(block, 1)
  })
  useStore.getState().setSel(file, { sheet, block: Math.max(0, block - 1), field: 0 })
}

export function deleteSheet(file: string, si?: number) {
  const doc = useStore.getState().docs[file]
  if (!doc?.def || doc.def.sheets.length < 1) return
  const sheet = si ?? doc.sel.sheet
  useStore.getState().mutateSchema(file, (def) => {
    def.sheets.splice(sheet, 1)
  })
  useStore.getState().setSel(file, { sheet: Math.max(0, sheet - 1), block: 0, field: 0 })
}
