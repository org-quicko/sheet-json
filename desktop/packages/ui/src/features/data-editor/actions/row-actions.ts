import { deleteRows, insertRow, moveRows } from "../utils/blocks"
import { rowCount } from "../utils/values"
import { useStore } from "#stores/workspace"
import { dataContext, syncLinkedSchema } from "./context"

/** Inserts an empty row at index `at` (clamped to the end) and selects it. */
export function insertRowAt(file: string, at: number) {
  const ctx = dataContext(file)
  if (!ctx) return
  const i = Math.max(0, Math.min(rowCount(ctx.block), at))
  ctx.edit((b) => insertRow(b, ctx.bdef, i))
  ctx.select({ r: i })
  syncLinkedSchema(file)
}

export function duplicateRow(file: string, r: number) {
  const ctx = dataContext(file)
  if (!ctx || r >= rowCount(ctx.block)) return
  ctx.edit((b) => {
    if (b["@entity"] === "table") b.rows.splice(r + 1, 0, structuredClone(b.rows[r]!))
    else b.items.splice(r + 1, 0, structuredClone(b.items[r]!))
  })
  ctx.select({ r: r + 1 })
  syncLinkedSchema(file)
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


export function addRow(file: string, below = true) {
  const ctx = dataContext(file)
  if (!ctx) return
  const at = Math.min(rowCount(ctx.block), ctx.doc.sel.r + (below ? 1 : 0))
  ctx.edit((b) => insertRow(b, ctx.bdef, at))
  ctx.select({ r: at })
  syncLinkedSchema(file)
}

export function removeRows(file: string, from: number, to: number) {
  const ctx = dataContext(file)
  if (!ctx) return
  const n = rowCount(ctx.block)
  if (from >= n) return ctx.select({ r: from })
  to = Math.min(to, n - 1)
  ctx.edit((b) => deleteRows(b, from, to))
  ctx.select({ r: Math.max(0, Math.min(from, rowCount(ctx.block) - (to - from + 1) - 1)) })
}

