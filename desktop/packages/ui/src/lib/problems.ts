import { useStore } from "#stores/workspace"
import { activeDoc } from "#stores/workspace"
import { validateDoc } from "./workbook"

/** Selects the next (or previous) validation problem, wrapping around. */
export function jumpToProblem(dir: 1 | -1 = 1) {
  const s = useStore.getState()
  const doc = activeDoc()
  if (!doc?.data) return
  // A problem about a whole block has no cell: it goes to the start of the block, as a click in the Problems panel does.
  const places = validateDoc(doc)
    .filter((i) => i.sheet)
    .map((i) => {
      const si = Math.max(0, doc.data!.sheets.findIndex((x) => x.name === i.sheet))
      const bi = Math.max(0, doc.data!.sheets[si]?.blocks.findIndex((x) => x.name === i.block) ?? 0)
      return { si, bi, r: Math.max(0, i.row), c: Math.max(0, i.col) }
    })
  if (!places.length) {
    s.toast("No problems found")
    return
  }
  const here = { si: doc.sel.sheet, bi: doc.sel.block, r: doc.sel.r, c: doc.sel.c }
  const cmp = (a: typeof here, b: typeof here) => a.si - b.si || a.bi - b.bi || a.r - b.r || a.c - b.c
  const list = places.sort(cmp)
  const next = dir === 1 ? list.find((p) => cmp(p, here) > 0) ?? list[0]! : [...list].reverse().find((p) => cmp(p, here) < 0) ?? list[list.length - 1]!
  s.setSel(doc.file, { sheet: next.si, block: next.bi, r: next.r, c: next.c })
  s.requestFocus()
}
