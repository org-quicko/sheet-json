import { copyColumnName, deleteColumn, insertColumn, moveColumn, sortRows } from "../utils/blocks"
import { useStore } from "#stores/workspace"
import { rowCount } from "../utils/values"
import { dataContext, syncLinkedSchema } from "./context"

/** Inserts an empty column at index `at` and selects it. */
export function insertColumnAt(file: string, at: number) {
  const ctx = dataContext(file)
  if (!ctx || ctx.block["@entity"] !== "table") return
  const i = Math.max(0, Math.min(ctx.block.header.length, at))
  ctx.edit((b) => insertColumn(b, i))
  ctx.select({ c: i })
  syncLinkedSchema(file)
}

export function duplicateColumn(file: string, c: number) {
  const ctx = dataContext(file)
  if (!ctx || ctx.block["@entity"] !== "table" || c >= ctx.block.header.length) return
  ctx.edit((b) => {
    if (b["@entity"] !== "table") return
    insertColumn(b, c + 1, copyColumnName(b.header, b.header[c]!), b.rows.map((row) => structuredClone(row[c] ?? null)))
  })
  ctx.select({ c: c + 1 })
  syncLinkedSchema(file)
}


/** Removes the columns from..to (inclusive); a table keeps at least one column. */
export function removeColumns(file: string, from: number, to: number) {
  const ctx = dataContext(file)
  if (!ctx || ctx.block["@entity"] !== "table") return
  if (to - from + 1 >= ctx.block.header.length) return useStore.getState().toast("A table needs at least one column", "error")
  ctx.edit((b) => {
    for (let c = to; c >= from; c--) deleteColumn(b, c)
  })
  ctx.select({ c: Math.max(0, Math.min(from, ctx.block.header.length - (to - from + 1) - 1)) })
}


export function moveColumnTo(file: string, c: number, dest: number) {
  const ctx = dataContext(file)
  if (!ctx || ctx.block["@entity"] !== "table") return
  let at = c
  ctx.edit((b) => void (at = moveColumn(b, c, dest)))
  ctx.select({ mode: "col", c: at, r: 0, fc: at, fr: Math.max(0, rowCount(ctx.block) - 1) })
}

/** Sorts the rows by a column (the data is reordered, so the new order is what gets saved). */
export function sortByColumn(file: string, c: number, dir: 1 | -1) {
  const ctx = dataContext(file)
  if (!ctx) return
  ctx.edit((b) => sortRows(b, c, dir))
}

