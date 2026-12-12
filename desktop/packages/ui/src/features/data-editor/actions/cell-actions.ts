import { fillDown, setCell, setHeader } from "../utils/blocks"
import { useStore } from "#stores/workspace"
import { dataContext, syncLinkedSchema } from "./context"

export function editCell(file: string, r: number, c: number, text: string) {
  const ctx = dataContext(file)
  if (!ctx) return
  const oldKey = ctx.block["@entity"] === "list" && c === 0 ? Object.keys(ctx.block.items[r] ?? {})[0] : undefined
  ctx.edit((b) => setCell(b, ctx.bdef, r, c, text))
  syncLinkedSchema(file, oldKey !== undefined && text.trim() ? { from: oldKey, to: text.trim() } : undefined)
}

/** Renames a column of a data table, or adds a new column when `c` is past the last one. */
export function editHeader(file: string, c: number, name: string) {
  const ctx = dataContext(file)
  if (!ctx || ctx.block["@entity"] !== "table") return
  const n = name.trim()
  if (!n) return
  if (ctx.block.header.some((h, i) => i !== c && h === n)) return useStore.getState().toast(`A column named “${n}” already exists`, "error")
  ctx.edit((b) => void setHeader(b, c, n))
  const old = ctx.block.header[c]
  syncLinkedSchema(file, old !== undefined ? { from: old, to: n } : undefined)
}


export function fillCellDown(file: string) {
  const ctx = dataContext(file)
  if (!ctx) return
  const { r, c } = ctx.doc.sel
  ctx.edit((b) => fillDown(b, ctx.bdef, r, c))
}

