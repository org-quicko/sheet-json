import type { BlockDef, WorkbookDef } from "@sheet-tools/core"
import { useStore } from "#stores/workspace"
import { blockDefOf, rulesOf } from "#lib/workbook"

/**
 * The types of the rules without "required". During a check nothing is filled in for the person: a cell that nobody filled
 * in, or that was cleared, stays null, so it is marked when the schema requires it.
 */
const unfilled = (def: BlockDef | undefined): BlockDef | undefined =>
  def?.kind === "table" ? { ...def, columns: def.columns.map((c) => ({ ...c, required: false })) } : def

/** The rules for typing into a block during a check. Fields that the schema does not have keep the type they have in the workbook. */
const typingRules = (rules: BlockDef | undefined, own: BlockDef | undefined): BlockDef | undefined => {
  if (rules?.kind === "table" && own?.kind === "table") return { ...rules, columns: [...rules.columns, ...own.columns.filter((c) => !rules.columns.some((r) => r.name === c.name))] }
  if (rules?.kind === "list" && own?.kind === "list") return { ...rules, items: [...rules.items, ...own.items.filter((c) => !rules.items.some((r) => r.name === c.name))] }
  return rules ?? own
}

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
    bdef: doc.checkedBy ? unfilled(typingRules(rules, blockDefOf(doc.def, sheet.name, block.name))) : rules,
    /** Changes the selected block (one undo step). The schema follows; `defFn` covers what the data alone cannot say, such as a rename. */
    edit: (fn: (b: typeof block) => void, defFn?: (def: WorkbookDef) => void) => s.mutateBlock(file, doc.sel.sheet, doc.sel.block, fn, defFn),
    select: (patch: Parameters<typeof s.setSel>[1]) => s.setSel(file, patch),
  }
}
