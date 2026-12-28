import { describe, expect, it } from "vitest"
import type { TableData, WorkbookData, WorkbookDef } from "@sheet-tools/core"
import { useStore, type Doc } from "#stores/workspace"
import { validateDoc } from "#lib/workbook"
import { addRow } from "./row-actions"
import { editCell } from "./cell-actions"
import { clearRange } from "./selection-actions"

const def: WorkbookDef = {
  name: "w",
  sheets: [{ name: "s", blocks: [{ kind: "table", name: "t", columns: [{ name: "name", type: "string", required: true }, { name: "age", type: "integer", required: true }] }] }],
}
const data: WorkbookData = { "@entity": "workbook", name: "w", sheets: [{ "@entity": "sheet", name: "s", blocks: [{ "@entity": "table", name: "t", header: ["name", "age"], rows: [["Asha", 31]] }] }] }

function open(rules = def) {
  const doc: Doc = { file: "f", standalone: true, data, def, checkedBy: { name: "w.schema.json", def: rules }, dirty: false, saved: "", schemaSaved: "", sel: { sheet: 0, block: 0, field: 0, r: 0, c: 0 }, past: [], future: [] }
  useStore.setState({ docs: { f: doc }, active: "f" })
}
const doc = () => useStore.getState().docs.f!
const rows = () => (doc().data!.sheets[0]!.blocks[0] as TableData).rows
const marked = () => validateDoc(doc()).map((i) => [i.row, i.col])

describe("editing a workbook that is checked against a schema", () => {
  it("leaves a new row empty, so its required cells are marked", () => {
    open()
    addRow("f")
    expect(rows()[1]).toEqual([null, null])
    expect(marked()).toEqual([[1, 0], [1, 1]])
  })

  it("marks a required cell that was cleared", () => {
    open()
    clearRange("f")
    expect(rows()[0]![0]).toBeNull()
    expect(marked()).toEqual([[0, 0]])
    editCell("f", 0, 1, "")
    expect(rows()[0]![1]).toBeNull()
  })

  it("reads typed text as the type of the schema", () => {
    open()
    editCell("f", 0, 1, "40")
    expect(rows()[0]![1]).toBe(40)
    expect(marked()).toEqual([])
  })

  it("reads typed text as before in a column that the schema does not have", () => {
    open({ name: "w", sheets: [{ name: "s", blocks: [{ kind: "table", name: "t", columns: [{ name: "age", type: "integer" }] }] }] })
    editCell("f", 0, 0, "0012")
    expect(rows()[0]![0]).toBe("0012")
  })
})
