import type { WorkbookDef } from "@sheet-tools/core"
import { useStore } from "#stores/workspace"
import { blockDefOf } from "#lib/workbook"

/** The selected block of a data file with its schema definition, plus helpers to change it. Null when there is nothing to edit. */
export function dataContext(file: string) {
  const s = useStore.getState()
  const doc = s.docs[file]
  if (!doc?.data) return null
  const sheet = doc.data.sheets[doc.sel.sheet]
  const block = sheet?.blocks[doc.sel.block]
  if (!sheet || !block) return null
  return {
    doc,
    sheet,
    block,
    bdef: blockDefOf(doc.def, sheet.name, block.name),
    /** Changes the selected block (one undo step). The schema follows; `defFn` covers what the data alone cannot say, such as a rename. */
    edit: (fn: (b: typeof block) => void, defFn?: (def: WorkbookDef) => void) => s.mutateBlock(file, doc.sel.sheet, doc.sel.block, fn, defFn),
    select: (patch: Parameters<typeof s.setSel>[1]) => s.setSel(file, patch),
  }
}
