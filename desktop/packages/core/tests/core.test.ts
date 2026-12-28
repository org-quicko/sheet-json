import { describe, expect, it } from "vitest"
import {
  applyOp,
  arrayItems,
  checkValue,
  createEmptyData,
  inferWorkbookDef,
  jsonSchemaToWorkbook,
  newWorkbook,
  parseWorkbookDataText,
  validateWorkbook,
  workbookToJsonSchema,
  type FieldDef,
  type WorkbookDef,
} from "../src"

const wb: WorkbookDef = {
  name: "report_workbook",
  sheets: [
    {
      name: "summary_sheet",
      blocks: [
        {
          kind: "table",
          name: "payment_table",
          columns: [
            { name: "reference", type: "string", pattern: "^PAY-", description: "Ref" },
            { name: "amount", type: "number", minimum: 0, format: "BigDecimal" },
            { name: "status", type: "string", enum: ["paid", "due"] },
          ],
        },
        { kind: "list", name: "settings_list", items: [{ name: "currency", type: "string", enum: ["INR", "USD"] }] },
      ],
    },
  ],
}

describe("schema round trip", () => {
  it("serialises to the sheet-tools JSON Schema shape", () => {
    const s: any = workbookToJsonSchema(wb)
    expect(s.$schema).toContain("draft-07")
    expect(s.properties["@entity"].enum).toEqual(["workbook"])
    const table = s.properties.sheets.items.oneOf[0].properties.blocks.items.oneOf[0]
    expect(table.properties.header.items.map((h: any) => h.enum[0])).toEqual(["reference", "amount", "status"])
    expect(table.properties.rows.items.items[1].type).toEqual(["number", "null"])
    expect(table.properties.rows.items.items[1].format).toBe("bigdecimal")
    expect(table.properties.rows.items.items[0].type).toEqual(["string", "null"]) // optional by default
    const req = workbookToJsonSchema({ name: "w", sheets: [{ name: "s", blocks: [{ kind: "table", name: "t", columns: [{ name: "id", type: "string", required: true }] }] }] })
    expect((req as any).properties.sheets.items.oneOf[0].properties.blocks.items.oneOf[0].properties.rows.items.items[0].type).toBe("string")
    expect(jsonSchemaToWorkbook(req).sheets[0]!.blocks[0]).toMatchObject({ columns: [{ name: "id", required: true }] })
  })

  it("parses its own output back to the same definition", () => {
    expect(jsonSchemaToWorkbook(workbookToJsonSchema(wb))).toEqual(wb)
  })

  it("rejects non-workbook schemas", () => {
    expect(() => jsonSchemaToWorkbook({ properties: {} })).toThrow(/workbook schema/)
    expect(() => jsonSchemaToWorkbook(null)).toThrow()
  })

  it("starts new workbooks with one sheet and table", () => {
    expect(newWorkbook("x").sheets[0]!.blocks).toHaveLength(1)
  })
})

describe("validation", () => {
  it("accepts a valid empty document", () => {
    expect(validateWorkbook(createEmptyData(wb) as any, wb)).toEqual([])
  })

  it("reports cell level problems", () => {
    const data = parseWorkbookDataText(
      JSON.stringify({
        "@entity": "workbook",
        name: "report_workbook",
        sheets: [
          {
            "@entity": "sheet",
            name: "summary_sheet",
            blocks: [
              { "@entity": "table", name: "payment_table", header: ["reference", "amount", "status"], rows: [["PAY-1", 10, "paid"], ["X-2", -5, "late"], ["PAY-3", null, "due"]] },
              { "@entity": "list", name: "settings_list", items: [{ currency: "EUR" }, { nope: 1 }] },
            ],
          },
        ],
      }),
    )
    const issues = validateWorkbook(data, wb)
    const msgs = issues.map((i) => `${i.block}:${i.row}:${i.col}:${i.message}`)
    expect(msgs).toContain("payment_table:1:0:Does not match pattern ^PAY-")
    expect(msgs).toContain("payment_table:1:1:Minimum value is 0")
    expect(msgs).toContain("payment_table:1:2:Must be one of: paid, due")
    expect(msgs.some((m) => m.startsWith("payment_table:2"))).toBe(false)
    expect(msgs).toContain("settings_list:0:1:Must be one of: INR, USD")
    expect(msgs).toContain('settings_list:1:1:Unknown key "nope"')
  })

  it("checks primitive rules", () => {
    expect(checkValue("", { type: "string", required: true })).toBe("Value is required")
    expect(checkValue("", { type: "string" })).toBeNull() // optional by default
    expect(checkValue("1.5", { type: "integer" })).toMatch(/Expected integer/)
    expect(checkValue("true", { type: "boolean" })).toBeNull()
    expect(checkValue("[1]", { type: "array" })).toBeNull()
    expect(checkValue("abc", { type: "string", maxLength: 2 })).toBe("Maximum length is 2")
  })
})

describe("object fields", () => {
  const address = {
    name: "address",
    type: "object" as const,
    properties: [
      { name: "city", type: "string" as const, required: true },
      { name: "pin", type: "integer" as const },
    ],
  }
  const def: WorkbookDef = { name: "w", sheets: [{ name: "s", blocks: [{ kind: "table", name: "t", columns: [address] }] }] }

  it("keeps the properties of an object field through the JSON Schema", () => {
    expect(jsonSchemaToWorkbook(workbookToJsonSchema(def))).toEqual(def)
  })

  it("checks an object value against its properties", () => {
    expect(checkValue({ city: "Pune", pin: 411001 }, address)).toBeNull()
    expect(checkValue('{"city":"Pune"}', address)).toBeNull()
    expect(checkValue({ pin: 411001 }, address)).toBe("city: Value is required")
    expect(checkValue({ city: "Pune", pin: "x" }, address)).toMatch(/^pin: Expected integer/)
    expect(checkValue({ city: "Pune", zone: 1 }, address)).toBe('Unknown key "zone"')
    expect(checkValue({ zone: 1 }, { type: "object" })).toBeNull()
  })

  /** The schema of the object column, with other rules in it, read and written again. */
  const roundTrip = (rules: object) => {
    const at = (s: any) => s.properties.sheets.items.oneOf[0].properties.blocks.items.oneOf[0].properties.rows.items
    const schema = workbookToJsonSchema(def)
    at(schema).items[0] = { type: "object", ...rules }
    const read = jsonSchemaToWorkbook(schema)
    return { rule: (read.sheets[0]!.blocks[0] as any).columns[0], written: at(workbookToJsonSchema(read)).items[0] }
  }

  it("keeps which keys must be there, which may be null, and whether others are allowed", () => {
    const rules = { properties: { city: { type: "string" }, pin: { type: ["integer", "null"] } }, required: ["pin"], additionalProperties: true }
    const { rule, written } = roundTrip(rules)
    expect(written).toEqual({ type: "object", ...rules })
    expect(checkValue({ pin: null, zone: 1 }, rule)).toBeNull()
    expect(checkValue({ city: "Pune" }, rule)).toMatch(/^pin:/)
    expect(checkValue({ city: null, pin: 1 }, rule)).toMatch(/^city:/)
  })

  it("allows other keys when the schema does not say", () => {
    expect(checkValue({ zone: 1 }, roundTrip({ properties: { city: { type: "string" } } }).rule)).toBeNull()
  })

  it("does not take a value of another type for the right one", () => {
    expect(checkValue({ city: 77 }, address)).toMatch(/^city: Expected string/)
    expect(checkValue({ city: "Pune", pin: "002" }, address)).toMatch(/^pin: Expected integer/)
  })

  it("does not take what every object has for a key", () => {
    expect(checkValue({}, { type: "object", properties: [{ name: "constructor", type: "string", required: true }] })).toMatch(/^constructor:/)
  })

  it("writes allowed numbers as numbers", () => {
    expect(roundTrip({ properties: { n: { type: "integer", enum: [1, 2] } }, additionalProperties: false }).written.properties.n.enum).toEqual([1, 2])
  })

  it("drops the properties when the field stops being an object", async () => {
    const { applyOp } = await import("../src")
    const r = applyOp(def, [], { t: "updateField", sheet: "s", block: "t", field: "address", patch: { type: "string" } })
    expect((r.def.sheets[0]!.blocks[0] as any).columns[0].properties).toBeUndefined()
  })
})

describe("data parsing", () => {
  it("explains structural errors", () => {
    expect(() => parseWorkbookDataText("{")).toThrow(/Not valid JSON/)
    expect(() => parseWorkbookDataText('{"@entity":"sheet"}')).toThrow(/workbook/)
    expect(() => parseWorkbookDataText('{"@entity":"workbook","name":"a","sheets":[{"@entity":"sheet","name":"s","blocks":[{"@entity":"table","name":"t"}]}]}')).toThrow(/header and rows/)
  })
})

describe("inference", () => {
  it("infers types and nullability from data", () => {
    const def = inferWorkbookDef({
      "@entity": "workbook",
      name: "w",
      sheets: [
        {
          "@entity": "sheet",
          name: "s",
          blocks: [
            { "@entity": "table", name: "t", header: ["a", "b", "c"], rows: [["x", 1, true], ["y", 2.5, null]] },
            { "@entity": "list", name: "l", items: [{ k: 1 }, { k: 2 }] },
          ],
        },
      ],
    })
    const t: any = def.sheets[0]!.blocks[0]
    expect(t.columns).toEqual([
      { name: "a", type: "string" },
      { name: "b", type: "number" },
      { name: "c", type: "boolean" },
    ])
    expect((def.sheets[0]!.blocks[1] as any).items).toEqual([{ name: "k", type: "integer" }])
  })
})

describe("data-first sync", () => {
  const data = parseWorkbookDataText(
    JSON.stringify({ "@entity": "workbook", name: "w", sheets: [{ "@entity": "sheet", name: "s", blocks: [{ "@entity": "table", name: "t", header: ["a", "b"], rows: [[1, "x"]] }] }] }),
  )

  it("follows the data's structure and keeps the rules of fields it already knows", async () => {
    const { reconcileDef } = await import("../src")
    const def = { name: "w", sheets: [{ name: "s", blocks: [{ kind: "table" as const, name: "t", columns: [{ name: "b", type: "string" as const, required: true }, { name: "gone", type: "string" as const }] }] }] }
    const out = reconcileDef(def, data)
    const cols = (out.sheets[0]!.blocks[0] as any).columns
    expect(cols.map((c: any) => c.name)).toEqual(["a", "b"])
    expect(cols[1].required).toBe(true)
    expect(cols[0].type).toBe("integer")
    expect(reconcileDef(out, data)).toBe(out)
  })

  it("adds what a schema describes to data, without touching rows", async () => {
    const { ensureStructure } = await import("../src")
    const def = { name: "w", sheets: [{ name: "s", blocks: [{ kind: "table" as const, name: "t", columns: [{ name: "a", type: "integer" as const }, { name: "c", type: "string" as const }] }, { kind: "list" as const, name: "l", items: [{ name: "k", type: "string" as const }] }] }] }
    const out = ensureStructure(data, def)
    const t = out.sheets[0]!.blocks[0] as any
    expect(t.header).toEqual(["a", "b", "c"])
    expect(t.rows).toEqual([[1, "x", null]])
    expect((out.sheets[0]!.blocks[1] as any).items).toEqual([{ k: null }])
    expect(ensureStructure(out, def)).toBe(out)
  })

  it("reads schemas that reuse a block through definitions and $ref, as the sheet-json generators write them", () => {
    const def: WorkbookDef = { name: "w", sheets: [{ name: "s", blocks: [{ kind: "table", name: "t", columns: [{ name: "a", type: "integer", required: true }] }] }] }
    const schema: any = workbookToJsonSchema(def)
    const block = schema.properties.sheets.items.oneOf[0].properties.blocks.items.oneOf[0]
    schema.definitions = { t: block }
    schema.properties.sheets.items.oneOf[0].properties.blocks.items.oneOf[0] = { $ref: "#/definitions/t" }
    expect(jsonSchemaToWorkbook(schema)).toEqual(def)
  })

  it("lets list values be null, even for a key marked required or written without null", () => {
    const def: WorkbookDef = { name: "w", sheets: [{ name: "s", blocks: [{ kind: "list", name: "l", items: [{ name: "k", type: "string", required: true }] }] }] }
    const data = { name: "w", "@entity": "workbook", sheets: [{ name: "s", "@entity": "sheet", blocks: [{ name: "l", "@entity": "list", items: [{ k: null }] }] }] } as any
    expect(validateWorkbook(data, def)).toEqual([])
    const text = JSON.stringify(workbookToJsonSchema(def))
    expect(text).toContain('["string","null"]')
    const plain = text.replace('["string","null"]', '"string"')
    expect((jsonSchemaToWorkbook(JSON.parse(plain)).sheets[0]!.blocks[0] as any).items[0].required).toBeUndefined()
  })

  describe("model changes carry data along", () => {
    const def: WorkbookDef = {
      name: "w",
      sheets: [{ name: "s", blocks: [{ kind: "table", name: "t", columns: [{ name: "a", type: "string" }, { name: "b", type: "string" }] }, { kind: "list", name: "l", items: [{ name: "k", type: "string" }] }] }],
    }
    const data = (): any => ({
      name: "w",
      "@entity": "workbook",
      sheets: [{ name: "s", "@entity": "sheet", blocks: [{ name: "t", "@entity": "table", header: ["a", "b"], rows: [["1", "x"], ["oops", null]] }, { name: "l", "@entity": "list", items: [{ k: "7" }] }] }],
    })

    it("renames a field in the model and in every data file", async () => {
      const { applyOp } = await import("../src")
      const r = applyOp(def, [data(), data()], { t: "updateField", sheet: "s", block: "t", field: "a", patch: { name: "alpha" } })
      expect((r.def.sheets[0]!.blocks[0] as any).columns[0].name).toBe("alpha")
      expect(r.datas.every((d) => (d.sheets[0]!.blocks[0] as any).header[0] === "alpha")).toBe(true)
      expect(r.impacts[0]!.carried).toBe(2)
    })

    it("converts values on a type change and counts what cannot be converted", async () => {
      const { applyOp } = await import("../src")
      const r = applyOp(def, [data()], { t: "updateField", sheet: "s", block: "t", field: "a", patch: { type: "integer" } })
      expect((r.datas[0]!.sheets[0]!.blocks[0] as any).rows).toEqual([[1, "x"], ["oops", null]])
      expect(r.impacts[0]).toEqual({ carried: 1, lost: 0, unconverted: 1 })
    })

    it("counts the values a removal deletes, and adds new fields as empty cells", async () => {
      const { applyOp } = await import("../src")
      const removed = applyOp(def, [data()], { t: "removeField", sheet: "s", block: "t", field: "b" })
      expect((removed.datas[0]!.sheets[0]!.blocks[0] as any).header).toEqual(["a"])
      expect(removed.impacts[0]!.lost).toBe(1)
      const added = applyOp(def, [data()], { t: "addField", sheet: "s", block: "t", field: { name: "c", type: "number" } })
      expect((added.datas[0]!.sheets[0]!.blocks[0] as any).rows[0]).toEqual(["1", "x", null])
      const list = applyOp(def, [data()], { t: "updateField", sheet: "s", block: "l", field: "k", patch: { name: "key" } })
      expect((list.datas[0]!.sheets[0]!.blocks[1] as any).items).toEqual([{ key: "7" }])
    })

    it("refuses an op that does not apply", async () => {
      const { opError } = await import("../src")
      expect(opError(def, { t: "addField", sheet: "s", block: "t", field: { name: "a", type: "string" } })).toMatch(/already exists/)
      expect(opError(def, { t: "removeBlock", sheet: "s", block: "nope" })).toMatch(/no block/)
    })
  })
})

describe("a table whose header differs from the schema", () => {
  const def: WorkbookDef = {
    name: "w",
    sheets: [{ name: "s", blocks: [{ kind: "table", name: "t", columns: [{ name: "name", type: "string", required: true }, { name: "age", type: "integer" }] }] }],
  }
  const issues = (header: string[], rows: any[][]) =>
    validateWorkbook({ "@entity": "workbook", name: "w", sheets: [{ "@entity": "sheet", name: "s", blocks: [{ "@entity": "table", name: "t", header, rows }] }] }, def)
  const cells = (found: ReturnType<typeof issues>) => found.filter((i) => i.row >= 0).map((i) => [i.row, i.col, i.field])

  it("judges each cell by the column with its header's name, and still reports the header", () => {
    const found = issues(["age", "name"], [[31, "Asha"], ["old", "Ben"], [45, null]])
    expect(cells(found)).toEqual([[1, 0, "age"], [2, 1, "name"]])
    expect(found.filter((i) => i.row < 0)).toHaveLength(1)
  })

  it("has no rule for a column that the schema does not have", () => {
    const found = issues(["nick", "age"], [[null, "old"]])
    expect(cells(found)).toEqual([[0, 1, "age"]])
    expect(found.filter((i) => i.row < 0)).toHaveLength(1)
  })
})

describe("a very large check", () => {
  it("reports every problem", () => {
    const n = 200_000
    const rows = Array.from({ length: n }, () => ["old"])
    const data = { "@entity": "workbook" as const, name: "w", sheets: [{ "@entity": "sheet" as const, name: "s", blocks: [{ "@entity": "table" as const, name: "t", header: ["age"], rows }] }] }
    expect(validateWorkbook(data, { name: "w", sheets: [{ name: "s", blocks: [{ kind: "table", name: "t", columns: [{ name: "age", type: "integer" }] }] }] })).toHaveLength(n)
  })
})

describe("array fields", () => {
  const tags = (items?: FieldDef) => ({ name: "tags", type: "array" as const, required: true, ...(items ? { items } : {}) })
  const def = (field: FieldDef): WorkbookDef => ({ name: "w", sheets: [{ name: "s", blocks: [{ kind: "table", name: "t", columns: [field] }] }] })

  it("keeps the item type through the JSON Schema, and any type when there is none", () => {
    for (const field of [tags(), tags(arrayItems("integer")), tags({ name: "item", type: "object", properties: [{ name: "city", type: "string", required: true }] })]) {
      expect(jsonSchemaToWorkbook(workbookToJsonSchema(def(field)))).toEqual(def(field))
    }
  })

  it("checks each item, in a value and in the text of a cell", () => {
    const numbers = tags(arrayItems("integer"))
    expect(checkValue([1, 2], numbers)).toBeNull()
    expect(checkValue([], numbers)).toBeNull()
    expect(checkValue([1, "2"], numbers)).toBe("Item 2: Expected integer, got string")
    expect(checkValue('[1, "2"]', numbers)).toMatch(/^Item 2:/)
    expect(checkValue([null], numbers)).toMatch(/^Item 1:/)
    expect(checkValue([""], tags(arrayItems("string")))).toBeNull()
    expect(checkValue([1, "x", null], tags())).toBeNull()
  })

  it("drops the item type when the field stops being an array", () => {
    const r = applyOp(def(tags(arrayItems("integer"))), [], { t: "updateField", sheet: "s", block: "t", field: "tags", patch: { type: "string" } })
    expect(r.def).toEqual(def({ name: "tags", type: "string", required: true }))
  })
})
