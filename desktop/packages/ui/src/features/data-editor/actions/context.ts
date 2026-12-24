import type { BlockDef, WorkbookDef } from "@sheet-tools/core"
import { useStore } from "#stores/workspace"
import { blockDefOf, rulesOf } from "#lib/workbook"

/**
 * The types of the rules without "required". During a check nothing is filled in for the person: a cell that nobody filled
 * in, or that was cleared, stays null, so it is marked when the schema requires it.
 */
const unfilled = (def: BlockDef | undefined): BlockDef | undefined =>
  def?.kind === "table" ? { ...def, columns: def.columns.map((c) => ({ ...c, required: false })) } : def

/** The selected block of a data file with its schema definition, plus helpers to change it. Null when there is nothing to edit. */
export function dataContext(file: string) {
  const s = useStore.getState()
  const doc = s.docs[file]
  if (!doc?.data) return null
  const sheet = doc.data.sheets[doc.sel.sheet]
  const block = sheet?.blocks[doc.sel.block]
  if (!sheet || !block) return null
  const rules = blockDefOf(rulesOf(doc), sheet.name, block.name)
  return {
    doc,
    sheet,
    block,
    bdef: doc.checkedBy ? unfilled(rules) : rules,
    /** Changes the selected block (one undo step). The schema follows; `defFn` covers what the data alone cannot say, such as a rename. */
    edit: (fn: (b: typeof block) => void, defFn?: (def: WorkbookDef) => void) => s.mutateBlock(file, doc.sel.sheet, doc.sel.block, fn, defFn),
    select: (patch: Parameters<typeof s.setSel>[1]) => s.setSel(file, patch),
  }
}
