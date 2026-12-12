import { newField, type BlockDef, type FieldDef, type WorkbookDef } from "@sheet-tools/core"
import { useStore, type Doc } from "./store"
import { blockDefOf, cellValue, copyColumnName, deleteColumn, deleteRows, insertColumn, displayValue, fillDown, insertRow, rowCount, setCell, setHeader, validateWithSchemas, toTsv, selRect, moveRows, moveColumn, sortRows } from "./grid"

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

/** After a data edit: new columns or list keys are added to the linked schema (unsaved). */
function syncSchema(file: string, rename?: { from: string; to: string }) {
  const doc = useStore.getState().docs[file]
  if (doc) void useStore.getState().syncSchema(file, doc.sel.sheet, doc.sel.block, rename)
}

export function editCell(file: string, r: number, c: number, text: string) {
  const ctx = dataContext(file)
  if (!ctx) return
  const oldKey = ctx.block["@entity"] === "list" && c === 0 ? Object.keys(ctx.block.items[r] ?? {})[0] : undefined
  useStore.getState().mutateBlock(file, ctx.doc.sel.sheet, ctx.doc.sel.block, (b) => setCell(b, ctx.bdef, r, c, text))
  syncSchema(file, oldKey !== undefined && text.trim() ? { from: oldKey, to: text.trim() } : undefined)
}

/** Renames a column of a data table, or adds a new column when `c` is past the last one. */
export function editHeader(file: string, c: number, name: string) {
  const ctx = dataContext(file)
  if (!ctx || ctx.block["@entity"] !== "table") return
  const n = name.trim()
  if (!n) return
  if (ctx.block.header.some((h, i) => i !== c && h === n)) return useStore.getState().toast(`A column named “${n}” already exists`, "error")
  useStore.getState().mutateBlock(file, ctx.doc.sel.sheet, ctx.doc.sel.block, (b) => void setHeader(b, c, n))
  const old = ctx.block.header[c]
  syncSchema(file, old !== undefined ? { from: old, to: n } : undefined)
}

/** Inserts an empty row at index `at` (clamped to the end) and selects it. */
export function insertRowAt(file: string, at: number) {
  const ctx = dataContext(file)
  if (!ctx) return
  const i = Math.max(0, Math.min(rowCount(ctx.block), at))
  useStore.getState().mutateBlock(file, ctx.doc.sel.sheet, ctx.doc.sel.block, (b) => insertRow(b, ctx.bdef, i))
  useStore.getState().setSel(file, { r: i })
  syncSchema(file)
}

export function duplicateRow(file: string, r: number) {
  const ctx = dataContext(file)
  if (!ctx || r >= rowCount(ctx.block)) return
  useStore.getState().mutateBlock(file, ctx.doc.sel.sheet, ctx.doc.sel.block, (b) => {
    if (b["@entity"] === "table") b.rows.splice(r + 1, 0, structuredClone(b.rows[r]!))
    else b.items.splice(r + 1, 0, structuredClone(b.items[r]!))
  })
  useStore.getState().setSel(file, { r: r + 1 })
  syncSchema(file)
}

/** Empties every cell of a row (table) or the value of an item (list). */
export function clearRow(file: string, r: number) {
  const ctx = dataContext(file)
  if (!ctx || r >= rowCount(ctx.block)) return
  const cols = ctx.block["@entity"] === "table" ? ctx.block.header.length : 2
  useStore.getState().mutateBlock(file, ctx.doc.sel.sheet, ctx.doc.sel.block, (b) => {
    for (let c = b["@entity"] === "table" ? 0 : 1; c < cols; c++) setCell(b, ctx.bdef, r, c, "")
  })
}

export function clearColumn(file: string, c: number) {
  const ctx = dataContext(file)
  if (!ctx || ctx.block["@entity"] !== "table" || c >= ctx.block.header.length) return
  useStore.getState().mutateBlock(file, ctx.doc.sel.sheet, ctx.doc.sel.block, (b) => {
    for (let r = 0; r < rowCount(b); r++) setCell(b, ctx.bdef, r, c, "")
  })
}

/** Inserts an empty column at index `at` and selects it. */
export function insertColumnAt(file: string, at: number) {
  const ctx = dataContext(file)
  if (!ctx || ctx.block["@entity"] !== "table") return
  const i = Math.max(0, Math.min(ctx.block.header.length, at))
  useStore.getState().mutateBlock(file, ctx.doc.sel.sheet, ctx.doc.sel.block, (b) => insertColumn(b, i))
  useStore.getState().setSel(file, { c: i })
  syncSchema(file)
}

export function duplicateColumn(file: string, c: number) {
  const ctx = dataContext(file)
  if (!ctx || ctx.block["@entity"] !== "table" || c >= ctx.block.header.length) return
  useStore.getState().mutateBlock(file, ctx.doc.sel.sheet, ctx.doc.sel.block, (b) => {
    if (b["@entity"] !== "table") return
    insertColumn(b, c + 1, copyColumnName(b.header, b.header[c]!), b.rows.map((row) => structuredClone(row[c] ?? null)))
  })
  useStore.getState().setSel(file, { c: c + 1 })
  syncSchema(file)
}

export function removeColumn(file: string, c: number) {
  const ctx = dataContext(file)
  if (!ctx || ctx.block["@entity"] !== "table" || c >= ctx.block.header.length) return
  if (ctx.block.header.length < 2) return useStore.getState().toast("A table needs at least one column", "error")
  useStore.getState().mutateBlock(file, ctx.doc.sel.sheet, ctx.doc.sel.block, (b) => deleteColumn(b, c))
  useStore.getState().setSel(file, { c: Math.max(0, Math.min(c, ctx.block.header.length - 2)) })
}

/** Removes the columns from..to (inclusive); a table keeps at least one column. */
export function removeColumns(file: string, from: number, to: number) {
  const ctx = dataContext(file)
  if (!ctx || ctx.block["@entity"] !== "table") return
  if (to - from + 1 >= ctx.block.header.length) return useStore.getState().toast("A table needs at least one column", "error")
  useStore.getState().mutateBlock(file, ctx.doc.sel.sheet, ctx.doc.sel.block, (b) => {
    for (let c = to; c >= from; c--) deleteColumn(b, c)
  })
  useStore.getState().setSel(file, { c: Math.max(0, Math.min(from, ctx.block.header.length - (to - from + 1) - 1)) })
}

/** Moves the rows from..to so they sit before row `dest`, and keeps them selected. */
export function moveRowsTo(file: string, from: number, to: number, dest: number) {
  const ctx = dataContext(file)
  if (!ctx || from < 0) return
  const n = rowCount(ctx.block)
  const fc = Math.max(0, (ctx.block["@entity"] === "table" ? ctx.block.header.length : 2) - 1)
  const store = useStore.getState()
  const at0 = Math.min(dest, n)
  if (from >= n) {
    // Empty placeholder rows moved into the data open up empty rows there; moved within the empty area they change nothing.
    if (at0 >= n) return
    const count = to - from + 1
    store.mutateBlock(file, ctx.doc.sel.sheet, ctx.doc.sel.block, (b) => {
      for (let k = 0; k < count; k++) insertRow(b, ctx.bdef, at0)
    })
    return store.setSel(file, { mode: "row", r: at0, c: 0, fr: at0 + count - 1, fc })
  }
  const last = Math.min(to, n - 1)
  let at = from
  store.mutateBlock(file, ctx.doc.sel.sheet, ctx.doc.sel.block, (b) => void (at = moveRows(b, from, last, at0)))
  store.setSel(file, { mode: "row", r: at, c: 0, fr: at + (last - from), fc })
}

export function moveColumnTo(file: string, c: number, dest: number) {
  const ctx = dataContext(file)
  if (!ctx || ctx.block["@entity"] !== "table") return
  let at = c
  useStore.getState().mutateBlock(file, ctx.doc.sel.sheet, ctx.doc.sel.block, (b) => void (at = moveColumn(b, c, dest)))
  useStore.getState().setSel(file, { mode: "col", c: at, r: 0, fc: at, fr: Math.max(0, rowCount(ctx.block) - 1) })
}

/** Sorts the rows by a column (the data is reordered, so the new order is what gets saved). */
export function sortByColumn(file: string, c: number, dir: 1 | -1) {
  const ctx = dataContext(file)
  if (!ctx) return
  useStore.getState().mutateBlock(file, ctx.doc.sel.sheet, ctx.doc.sel.block, (b) => sortRows(b, c, dir))
}

export function addRow(file: string, below = true) {
  const ctx = dataContext(file)
  if (!ctx) return
  const at = Math.min(rowCount(ctx.block), ctx.doc.sel.r + (below ? 1 : 0))
  useStore.getState().mutateBlock(file, ctx.doc.sel.sheet, ctx.doc.sel.block, (b) => insertRow(b, ctx.bdef, at))
  useStore.getState().setSel(file, { r: at })
  syncSchema(file)
}

export function removeRows(file: string, from: number, to: number) {
  const ctx = dataContext(file)
  const n = ctx ? rowCount(ctx.block) : 0
  if (!ctx || from >= n) return useStore.getState().setSel(file, { r: from })
  to = Math.min(to, n - 1)
  useStore.getState().mutateBlock(file, ctx.doc.sel.sheet, ctx.doc.sel.block, (b) => deleteRows(b, from, to))
  useStore.getState().setSel(file, { r: Math.max(0, Math.min(from, rowCount(ctx.block) - (to - from + 1) - 1)) })
}

export function fillCellDown(file: string) {
  const ctx = dataContext(file)
  if (!ctx) return
  const { r, c } = ctx.doc.sel
  useStore.getState().mutateBlock(file, ctx.doc.sel.sheet, ctx.doc.sel.block, (b) => fillDown(b, ctx.bdef, r, c))
}

/** The selected cells, limited to the data (the empty rows and columns past it are left out). */
export function selectedRect(file: string) {
  const ctx = dataContext(file)
  if (!ctx) return null
  const nCols = ctx.block["@entity"] === "table" ? ctx.block.header.length : 2
  const nRows = rowCount(ctx.block)
  const q = selRect(ctx.doc.sel, nRows, nCols)
  const rect = { r1: q.r1, c1: q.c1, r2: Math.min(q.r2, nRows - 1), c2: Math.min(q.c2, nCols - 1) }
  return rect.r2 < rect.r1 || rect.c2 < rect.c1 ? null : rect
}

/** Empties every selected cell (a whole row, a whole column or a range). */
export function clearRange(file: string) {
  const ctx = dataContext(file)
  const q = selectedRect(file)
  if (!ctx || !q) return
  useStore.getState().mutateBlock(file, ctx.doc.sel.sheet, ctx.doc.sel.block, (b) => {
    for (let r = q.r1; r <= q.r2; r++) for (let c = q.c1; c <= q.c2; c++) if (b["@entity"] === "table" || c > 0) setCell(b, ctx.bdef, r, c, "")
  })
}

/** Copies the selection as tab-separated text, so it pastes into Excel or Sheets. */
export async function copyCell(file: string, cut = false) {
  const ctx = dataContext(file)
  const q = selectedRect(file)
  if (!ctx || !q) return
  await navigator.clipboard?.writeText(toTsv(ctx.block, q.r1, q.c1, q.r2, q.c2))
  if (cut) clearRange(file)
}

export async function pasteCells(file: string, text?: string) {
  const ctx = dataContext(file)
  if (!ctx) return
  const raw = text ?? (await navigator.clipboard?.readText()) ?? ""
  if (!raw) return
  const lines = raw.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n").map((l) => l.split("\t"))
  const sr = selRect(ctx.doc.sel, 0, 0)
  const r = ctx.doc.sel.mode === "col" ? 0 : sr.r1
  const c = ctx.doc.sel.mode === "row" ? 0 : sr.c1
  useStore.getState().mutateBlock(file, ctx.doc.sel.sheet, ctx.doc.sel.block, (b) => {
    lines.forEach((cells, dr) => {
      if (r + dr >= rowCount(b)) insertRow(b, ctx.bdef, rowCount(b))
      cells.forEach((cell, dc) => {
        const col = c + dc
        if (b["@entity"] === "table" || col < 2) setCell(b, ctx.bdef, r + dr, col, cell)
      })
    })
  })
  syncSchema(file)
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

/* ---------- data sheets (the tabs along the bottom of the data view) ---------- */

export function dataSheetNameError(data: { sheets: { name: string }[] }, name: string, except?: number): string | null {
  const n = name.trim()
  if (!n) return "A sheet needs a name"
  if (data.sheets.some((s, i) => i !== except && s.name === n)) return `A sheet named “${n}” already exists`
  return null
}

export function addDataSheet(file: string): number {
  const doc = useStore.getState().docs[file]
  if (!doc?.data) return -1
  let n = doc.data.sheets.length + 1
  while (doc.data.sheets.some((s) => s.name === `sheet_${n}`)) n++
  useStore.getState().mutateWorkbook(file, (w) => void w.sheets.push({ "@entity": "sheet", name: `sheet_${n}`, blocks: [] }))
  const idx = doc.data.sheets.length
  useStore.getState().setSel(file, { sheet: idx, block: 0, r: 0, c: 0 })
  return idx
}

export function renameDataSheet(file: string, si: number, name: string): boolean {
  const doc = useStore.getState().docs[file]
  if (!doc?.data || dataSheetNameError(doc.data, name, si)) return false
  useStore.getState().mutateWorkbook(file, (w) => void (w.sheets[si]!.name = name.trim()))
  return true
}

export function deleteDataSheet(file: string, si: number) {
  const doc = useStore.getState().docs[file]
  if (!doc?.data || doc.data.sheets.length < 2) return useStore.getState().toast("A workbook needs at least one sheet", "error")
  useStore.getState().mutateWorkbook(file, (w) => void w.sheets.splice(si, 1))
  useStore.getState().setSel(file, { sheet: Math.max(0, Math.min(si, doc.data.sheets.length - 2)), block: 0, r: 0, c: 0 })
}

export function duplicateDataSheet(file: string, si: number) {
  const doc = useStore.getState().docs[file]
  const src = doc?.data?.sheets[si]
  if (!doc?.data || !src) return
  let name = `${src.name}_copy`
  for (let i = 2; doc.data.sheets.some((s) => s.name === name); i++) name = `${src.name}_copy${i}`
  useStore.getState().mutateWorkbook(file, (w) => void w.sheets.splice(si + 1, 0, { ...structuredClone(src), name }))
  useStore.getState().setSel(file, { sheet: si + 1, block: 0, r: 0, c: 0 })
}
