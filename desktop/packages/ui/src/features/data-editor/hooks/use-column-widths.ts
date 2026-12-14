import { useEffect, useState } from "react"
import { GUTTER_W } from "../utils/layout"

const LIST_TRACKS = ["minmax(160px, 280px)", "minmax(200px, 1fr)"]
const LIST_MIN = [160, 200]
const DEFAULT_MIN = 150

/**
 * Column widths the user dragged, remembered per file, sheet and block. Columns never resized stay flexible.
 * Returns the CSS grid template for a row, the minimum total width and a setter.
 */
export function useColumnWidths(storageKey: string, columnCount: number, isList: boolean) {
  const [widths, setWidths] = useState<number[]>([])
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? "[]")
      setWidths(Array.isArray(saved) ? saved.filter((n) => typeof n === "number") : [])
    } catch {
      setWidths([])
    }
  }, [storageKey])

  const setColWidth = (i: number, w: number | undefined) => {
    const next = [...widths]
    next[i] = w as number
    setWidths(next)
    try {
      localStorage.setItem(storageKey, JSON.stringify(next.map((n) => n ?? null)))
    } catch {
      /* not remembered */
    }
  }

  const columns = Array.from({ length: columnCount }, (_, i) => i)
  const track = (i: number) => (widths[i] ? `${widths[i]}px` : ((isList && LIST_TRACKS[i]) || `minmax(${DEFAULT_MIN}px, 1fr)`))
  const template = `${GUTTER_W}px ${columns.map(track).join(" ")}`
  const totalWidth = GUTTER_W + columns.reduce((sum, i) => sum + (widths[i] || ((isList && LIST_MIN[i]) || DEFAULT_MIN)), 0)
  return { template, totalWidth, setColWidth }
}
