import { describe, expect, it } from "vitest"
import type { WorkbookData, WorkbookDef } from "@sheet-tools/core"
import { useStore, type Doc } from "#stores/workspace"
import { jumpToProblem } from "./problems"

const def: WorkbookDef = { name: "w", sheets: [{ name: "s", blocks: [{ kind: "table", name: "people", columns: [{ name: "age", type: "integer" }] }] }] }
const table = (name: string, rows: (string | number)[][]) => ({ "@entity": "table" as const, name, header: ["age"], rows })

/** The schema does not define "cargo": a problem about the whole block, with no cell. */
function open(people: (string | number)[][]) {
  const data: WorkbookData = { "@entity": "workbook", name: "w", sheets: [{ "@entity": "sheet", name: "s", blocks: [table("people", people), table("cargo", [[1]])] }] }
  const doc: Doc = { file: "f", standalone: true, data, def, checkedBy: { name: "w.schema.json", def }, dirty: false, saved: "", schemaSaved: "", sel: { sheet: 0, block: 0, field: 0, r: 0, c: 0 }, past: [], future: [] }
  useStore.setState({ docs: { f: doc }, active: "f" })
}
const go = (dir: 1 | -1) => {
  jumpToProblem(dir)
  const { block, r } = useStore.getState().docs.f!.sel
  return [block, r]
}

describe("next and previous problem", () => {
  it("goes to a block problem when it is the only one", () => {
    open([[1]])
    expect(go(1)).toEqual([1, 0])
    expect(go(-1)).toEqual([1, 0])
  })

  it("steps through cell and block problems both ways without getting stuck", () => {
    open([[1], ["old"]])
    expect([go(1), go(1), go(1)]).toEqual([[0, 1], [1, 0], [0, 1]])
    expect([go(-1), go(-1), go(-1)]).toEqual([[1, 0], [0, 1], [1, 0]])
  })
})
