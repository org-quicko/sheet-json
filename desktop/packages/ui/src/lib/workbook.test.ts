import { describe, expect, it } from "vitest"
import type { WorkbookData, WorkbookDef } from "@sheet-tools/core"
import { validateDoc } from "./workbook"

const def: WorkbookDef = { name: "crew", sheets: [{ name: "s", blocks: [{ kind: "table", name: "people", columns: [{ name: "age", type: "integer" }] }] }] }
const workbook = (name: string, block: string, age: string | number): WorkbookData => ({
  "@entity": "workbook",
  name,
  sheets: [{ "@entity": "sheet", name: "s", blocks: [{ "@entity": "table", name: block, header: ["age"], rows: [[age]] }] }],
})
const cells = (issues: ReturnType<typeof validateDoc>) => issues.map((i) => [i.block, i.row, i.col])

describe("validateDoc", () => {
  const checkedBy = { def }

  it("does not count a different workbook name as a problem when a schema is picked", () => {
    expect(validateDoc({ data: workbook("team", "people", 31), checkedBy })).toEqual([])
    expect(cells(validateDoc({ data: workbook("team", "people", "old"), checkedBy }))).toEqual([["people", 0, 0]])
  })

  it("reports a block that the picked schema does not define", () => {
    expect(cells(validateDoc({ data: workbook("team", "cargo", 31), checkedBy }))).toEqual([["cargo", -1, -1]])
  })

  it("judges by the picked schema, not by the file's own", () => {
    const own: WorkbookDef = { ...def, sheets: [] }
    expect(validateDoc({ data: workbook("crew", "people", 31), def: own, checkedBy })).toEqual([])
    expect(validateDoc({ data: workbook("crew", "people", 31), def: own })).not.toEqual([])
  })
})
