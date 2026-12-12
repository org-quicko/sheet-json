import { newField, type BlockDef, type FieldDef } from "@sheet-tools/core"
import { useStore, type Doc } from "./store"
import { blockDefOf, cellValue, deleteRows, displayValue, fillDown, insertRow, rowCount, setCell, validateWithSchemas, toTsv } from "./grid"

export function activeDoc(): Doc | undefined {
  const { active, docs } = useStore.getState()
  return active ? docs[active] : undefined
}

/* ---------------- schema builder ---------------- */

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

export function addSheet(file: string) {
  const doc = useStore.getState().docs[file]
  if (!doc?.def) return
  let n = doc.def.sheets.length + 1
  while (doc.def.sheets.some((s) => s.name === `sheet_${n}`)) n++
  const idx = doc.def.sheets.length
  useStore.getState().mutateSchema(file, (def) => {
    def.sheets.push({ name: `sheet_${n}`, blocks: [{ kind: "table", name: "table_1", columns: [newField("column_1")] }] })
  })
  useStore.getState().setSel(file, { sheet: idx, block: 0, field: 0 })
}

export function addBlock(file: string, kind: "table" | "list") {
  const doc = useStore.getState().docs[file]
  if (!doc?.def) return
  const sheetIdx = doc.sel.sheet
  const sheet = doc.def.sheets[sheetIdx]
  if (!sheet) return
  const prefix = kind === "table" ? "table" : "list"
  let n = sheet.blocks.length + 1
  while (sheet.blocks.some((b) => b.name === `${prefix}_${n}`)) n++
  const idx = sheet.blocks.length
  useStore.getState().mutateSchema(file, (def) => {
    def.sheets[sheetIdx]!.blocks.push(
      kind === "table"
        ? { kind: "table", name: `${prefix}_${n}`, columns: [newField("column_1")] }
        : { kind: "list", name: `${prefix}_${n}`, items: [newField("key_1")] },
    )
  })
  useStore.getState().setSel(file, { block: idx, field: 0 })
}

export function deleteBlock(file: string) {
  const doc = useStore.getState().docs[file]
  if (!doc?.def) return
  const { sheet, block } = doc.sel
  useStore.getState().mutateSchema(file, (def) => {
    def.sheets[sheet]?.blocks.splice(block, 1)
  })
  useStore.getState().setSel(file, { block: Math.max(0, block - 1), field: 0 })
}

export function deleteSheet(file: string) {
  const doc = useStore.getState().docs[file]
  if (!doc?.def || doc.def.sheets.length < 1) return
  const { sheet } = doc.sel
  useStore.getState().mutateSchema(file, (def) => {
    def.sheets.splice(sheet, 1)
  })
  useStore.getState().setSel(file, { sheet: Math.max(0, sheet - 1), block: 0, field: 0 })
}

/* ---------------- data grid ---------------- */

function dataContext(file: string) {
  const s = useStore.getState()
  const doc = s.docs[file]
  if (!doc?.data) return null
  const sheet = doc.data.sheets[doc.sel.sheet]
  const block = sheet?.blocks[doc.sel.block]
  if (!sheet || !block) return null
  const def = validateWithSchemas(doc.data, s.schemas).def
  return { s, doc, sheet, block, bdef: blockDefOf(def, sheet.name, block.name) }
}

export function editCell(file: string, r: number, c: number, text: string) {
  const ctx = dataContext(file)
  if (!ctx) return
  useStore.getState().mutateBlock(file, ctx.doc.sel.sheet, ctx.doc.sel.block, (b) => setCell(b, ctx.bdef, r, c, text))
}

export function addRow(file: string, below = true) {
  const ctx = dataContext(file)
  if (!ctx) return
  const at = Math.min(rowCount(ctx.block), ctx.doc.sel.r + (below ? 1 : 0))
  useStore.getState().mutateBlock(file, ctx.doc.sel.sheet, ctx.doc.sel.block, (b) => insertRow(b, ctx.bdef, at))
  useStore.getState().setSel(file, { r: at })
}

export function removeRows(file: string, from: number, to: number) {
  const ctx = dataContext(file)
  if (!ctx || rowCount(ctx.block) === 0) return
  useStore.getState().mutateBlock(file, ctx.doc.sel.sheet, ctx.doc.sel.block, (b) => deleteRows(b, from, to))
  useStore.getState().setSel(file, { r: Math.max(0, Math.min(from, rowCount(ctx.block) - (to - from + 1) - 1)) })
}

export function fillCellDown(file: string) {
  const ctx = dataContext(file)
  if (!ctx) return
  const { r, c } = ctx.doc.sel
  useStore.getState().mutateBlock(file, ctx.doc.sel.sheet, ctx.doc.sel.block, (b) => fillDown(b, ctx.bdef, r, c))
}

export async function copyCell(file: string, cut = false) {
  const ctx = dataContext(file)
  if (!ctx) return
  const { r, c } = ctx.doc.sel
  await navigator.clipboard?.writeText(toTsv(ctx.block, r, c, r, c))
  if (cut) editCell(file, r, c, "")
}

export async function pasteCells(file: string, text?: string) {
  const ctx = dataContext(file)
  if (!ctx) return
  const raw = text ?? (await navigator.clipboard?.readText()) ?? ""
  if (!raw) return
  const lines = raw.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n").map((l) => l.split("\t"))
  const { r, c } = ctx.doc.sel
  useStore.getState().mutateBlock(file, ctx.doc.sel.sheet, ctx.doc.sel.block, (b) => {
    lines.forEach((cells, dr) => {
      if (r + dr >= rowCount(b)) insertRow(b, ctx.bdef, rowCount(b))
      cells.forEach((cell, dc) => {
        const col = c + dc
        const max = b["@entity"] === "table" ? b.header.length : 2
        if (col < max) setCell(b, ctx.bdef, r + dr, col, cell)
      })
    })
  })
}

/** Selects the next (or previous) validation problem, wrapping around. */
export function jumpToProblem(dir: 1 | -1 = 1) {
  const s = useStore.getState()
  const doc = activeDoc()
  if (!doc?.data) return
  const { issues } = validateWithSchemas(doc.data, s.schemas)
  const cells = issues.filter((i) => i.row >= 0)
  if (!cells.length) {
    s.toast("No problems found")
    return
  }
  const pos = (i: { sheet: string; block: string; row: number; col: number }) => {
    const si = doc.data!.sheets.findIndex((x) => x.name === i.sheet)
    const bi = doc.data!.sheets[si]?.blocks.findIndex((x) => x.name === i.block) ?? 0
    return { si, bi, r: i.row, c: i.col }
  }
  const here = { si: doc.sel.sheet, bi: doc.sel.block, r: doc.sel.r, c: doc.sel.c }
  const cmp = (a: typeof here, b: typeof here) => a.si - b.si || a.bi - b.bi || a.r - b.r || a.c - b.c
  const list = cells.map(pos).sort(cmp)
  const next = dir === 1 ? list.find((p) => cmp(p, here) > 0) ?? list[0]! : [...list].reverse().find((p) => cmp(p, here) < 0) ?? list[list.length - 1]!
  s.setSel(doc.file, { sheet: next.si, block: next.bi, r: next.r, c: next.c })
  s.requestFocus()
}

export { cellValue, displayValue }
