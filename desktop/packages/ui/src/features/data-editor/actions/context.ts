import { useStore } from "#stores/workspace"
import { blockDefOf, validateWithSchemas } from "#lib/workbook"
import { syncSchema } from "../api/schema-sync"

/** The selected block of a data file with its schema definition, plus helpers to change it. Null when there is nothing to edit. */
export function dataContext(file: string) {
  const s = useStore.getState()
  const doc = s.docs[file]
  if (!doc?.data) return null
  const sheet = doc.data.sheets[doc.sel.sheet]
  const block = sheet?.blocks[doc.sel.block]
  if (!sheet || !block) return null
  const def = validateWithSchemas(doc.data, s.schemas).def
  return {
    doc,
    sheet,
    block,
    bdef: blockDefOf(def, sheet.name, block.name),
    /** Changes the selected block (one undo step). */
    edit: (fn: (b: typeof block) => void) => s.mutateBlock(file, doc.sel.sheet, doc.sel.block, fn),
    select: (patch: Parameters<typeof s.setSel>[1]) => s.setSel(file, patch),
  }
}

/** After a data edit: new columns or list keys are added to the linked schema (unsaved). */
export function syncLinkedSchema(file: string, rename?: { from: string; to: string }) {
  const doc = useStore.getState().docs[file]
  if (doc) void syncSchema(file, doc.sel.sheet, doc.sel.block, rename)
}
