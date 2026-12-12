import { useStore } from "#stores/workspace"
import { activeDoc } from "#stores/workspace"
import { validateWithSchemas } from "./workbook"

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
