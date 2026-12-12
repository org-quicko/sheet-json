import type { BlockData } from "@sheet-tools/core"
import { cellValue, displayValue } from "./values"

/** Tab separated text for a rectangular selection. */
export function toTsv(block: BlockData, r1: number, c1: number, r2: number, c2: number): string {
  const lines: string[] = []
  for (let r = r1; r <= r2; r++) {
    const cells: string[] = []
    for (let c = c1; c <= c2; c++) cells.push(displayValue(cellValue(block, r, c)).replace(/[\t\r\n]+/g, " "))
    lines.push(cells.join("\t"))
  }
  return lines.join("\n")
}

/** The rectangle a selection covers, clamped to the data. Whole-row and whole-column selections span the block. */
export function selRect(sel: { r: number; c: number; fr?: number; fc?: number; mode?: "cell" | "row" | "col" }, nRows: number, nCols: number) {
  const fr = sel.fr ?? sel.r
  const fc = sel.fc ?? sel.c
  let r1 = Math.min(sel.r, fr)
  let r2 = Math.max(sel.r, fr)
  let c1 = Math.min(sel.c, fc)
  let c2 = Math.max(sel.c, fc)
  if (sel.mode === "row") ((c1 = 0), (c2 = Math.max(0, nCols - 1)))
  if (sel.mode === "col") ((r1 = 0), (r2 = Math.max(0, nRows - 1)))
  return { r1, c1, r2, c2 }
}


export type SelMode = "cell" | "row" | "col"
/** An inclusive range of rows (r1..r2) and columns (c1..c2). */
export interface Rect {
  r1: number
  r2: number
  c1: number
  c2: number
}
