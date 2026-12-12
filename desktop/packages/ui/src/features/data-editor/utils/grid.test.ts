import { describe, expect, it } from "vitest"
import type { BlockDef, ListData, TableData } from "@sheet-tools/core"
import { coerceInput, gridCols, cellValue, rowCount } from "./values"
import { deleteRows, fillDown, insertRow, setCell } from "./blocks"
import { toTsv } from "./selection"

const def: BlockDef = {
  kind: "table",
  name: "t",
  columns: [
    { name: "ref", type: "string", required: true },
    { name: "amount", type: "number" },
    { name: "ok", type: "boolean", required: true },
  ],
}
const table = (): TableData => ({ "@entity": "table", name: "t", header: ["ref", "amount", "ok"], rows: [["a", 1, true], ["b", null, false]] })

describe("grid helpers", () => {
  it("coerces typed text by column type", () => {
    expect(coerceInput("12.5", { name: "x", type: "number" })).toBe(12.5)
    expect(coerceInput("abc", { name: "x", type: "number" })).toBe("abc")
    expect(coerceInput("", { name: "x", type: "number" })).toBeNull()
    expect(coerceInput("", { name: "x", type: "string" })).toBeNull() // optional by default
    expect(coerceInput("", { name: "x", type: "string", required: true })).toBe("")
    expect(coerceInput("true", { name: "x", type: "boolean" })).toBe(true)
    expect(coerceInput('{"a":1}', { name: "x", type: "object" })).toEqual({ a: 1 })
    expect(coerceInput("7")).toBe(7)
    expect(coerceInput("hello")).toBe("hello")
  })

  it("edits, inserts, fills and deletes table rows", () => {
    const b = table()
    setCell(b, def, 0, 1, "42")
    expect(b.rows[0]![1]).toBe(42)
    insertRow(b, def, 1)
    expect(b.rows).toHaveLength(3)
    expect(b.rows[1]).toEqual(["", null, false])
    fillDown(b, def, 2, 0)
    expect(b.rows[2]![0]).toBe("")
    deleteRows(b, 1, 1)
    expect(rowCount(b)).toBe(2)
    expect(toTsv(b, 0, 0, 1, 1)).toBe("a\t42\n\t")
  })

  it("treats list items as key/value rows", () => {
    const list: ListData = { "@entity": "list", name: "l", items: [{ currency: "INR" }] }
    const ldef: BlockDef = { kind: "list", name: "l", items: [{ name: "currency", type: "string" }, { name: "limit", type: "integer", required: true }] }
    expect(gridCols(list, ldef).map((c) => c.name)).toEqual(["key", "value"])
    expect(cellValue(list, 0, 0)).toBe("currency")
    insertRow(list, ldef, 1)
    expect(list.items[1]).toEqual({ limit: null })
    setCell(list, ldef, 1, 1, "9")
    expect(list.items[1]).toEqual({ limit: 9 })
    setCell(list, ldef, 0, 0, "ccy")
    expect(list.items[0]).toEqual({ ccy: "INR" })
  })
})
