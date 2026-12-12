import { setCell } from "../utils/blocks"
import { insertRow } from "../utils/blocks"
import { selRect, toTsv } from "../utils/selection"
import { rowCount } from "../utils/values"
import { dataContext, syncLinkedSchema } from "./context"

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
  ctx.edit((b) => {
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
  ctx.edit((b) => {
    lines.forEach((cells, dr) => {
      if (r + dr >= rowCount(b)) insertRow(b, ctx.bdef, rowCount(b))
      cells.forEach((cell, dc) => {
        const col = c + dc
        if (b["@entity"] === "table" || col < 2) setCell(b, ctx.bdef, r + dr, col, cell)
      })
    })
  })
  syncLinkedSchema(file)
}

