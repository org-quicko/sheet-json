import type { BlockData } from "@sheet-tools/core"
import { cellValue, displayValue, type GridCol } from "./values"

/** Width that fits the header and the first few hundred values of a column. */
export function fitWidth(block: BlockData, cols: GridCol[], i: number, nRows: number, isList: boolean): number {
  const ctx = document.createElement("canvas").getContext("2d")
  if (!ctx || i >= cols.length) return 150
  ctx.font = "13px ui-sans-serif, system-ui, sans-serif"
  let max = ctx.measureText(isList ? (i === 0 ? "Key" : "Value") : (cols[i]?.name ?? "")).width + (isList || !cols[i]?.type ? 0 : 56)
  for (let r = 0; r < Math.min(nRows, 300); r++) {
    const v = cellValue(block, r, i)
    max = Math.max(max, ctx.measureText(v === null || v === undefined ? "null" : displayValue(v)).width)
  }
  return Math.max(60, Math.min(600, Math.ceil(max + 28)))
}
