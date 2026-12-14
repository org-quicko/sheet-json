import type { ModelOp } from "@sheet-tools/core"
import { useModeler } from "#stores/modeler"
import { useStore } from "#stores/workspace"

const toast = (m: string) => useStore.getState().toast(m, "error")

/** Apply one schema edit, showing why it was refused if it was. */
export function runOp(op: ModelOp) {
  const error = useModeler.getState().edit(op)
  if (error) toast(error)
}

export const ask = (title: string, label: string, initial: string, confirmLabel: string, onSubmit: (v: string) => void) =>
  useStore.getState().askPrompt({ title, label, initial, confirmLabel, onSubmit })

/** Next unused "base_N" among names. */
export function nextName(base: string, taken: string[]) {
  let n = taken.length + 1
  while (taken.includes(`${base}_${n}`)) n++
  return `${base}_${n}`
}

/** Ask for a name and add a sheet to the open schema. */
export function addSheet() {
  const sheets = useModeler.getState().schema?.def.sheets ?? []
  ask("Add sheet", "Sheet name", nextName("sheet", sheets.map((s) => s.name)), "Add", (name) => runOp({ t: "addSheet", name }))
}

/** Ask for a name and add a table or list to a sheet of the open schema, then open it. */
export function addBlock(sheet: string, kind: "table" | "list") {
  const m = useModeler.getState()
  const blocks = m.schema?.def.sheets.find((s) => s.name === sheet)?.blocks.map((b) => b.name) ?? []
  ask(kind === "table" ? "New table" : "New list", "Name", nextName(kind, blocks), "Create", (name) => {
    const error = m.edit({ t: "addBlock", sheet, kind, name })
    if (error) toast(error)
    else m.select(sheet, name)
  })
}

/** Ask for a name and create a new schema. */
export function promptNewSchema() {
  ask("New schema", "Name (saved as <name>.schema.json)", "schema_1", "Create", (n) => void useModeler.getState().newSchema(n))
}
