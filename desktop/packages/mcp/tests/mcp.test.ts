import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import { createSheetToolsServer, startHttp, Workspace, type RunningHttp } from "../src/index.ts"
import { workbookToJsonSchemaText } from "@sheet-tools/core"

const schema = workbookToJsonSchemaText({
  name: "wb",
  sheets: [{ name: "s", blocks: [{ kind: "table", name: "t", columns: [{ name: "ref", type: "string", pattern: "^P-" }, { name: "amt", type: "number", minimum: 0 }] }] }],
})
const data = {
  "@entity": "workbook",
  name: "wb",
  sheets: [{ "@entity": "sheet", name: "s", blocks: [{ "@entity": "table", name: "t", header: ["ref", "amt"], rows: [["P-1", 5], ["X-2", -1]] }] }],
}

let dir: string
let confirm = true
let asked: string[] = []
let outside: string
const activity: string[] = []
/** Paths approved this session, shared by every server the way the desktop app shares them. */
let approved = new Set<string>()

const makeServer = () => {
  const ws = new Workspace(dir)
  return createSheetToolsServer({
    files: ws,
    external: { read: (p) => readFile(p, "utf8"), write: (p, t) => writeFile(p, t, "utf8") },
    confirm: async (m) => (asked.push(m), confirm),
    approved,
    onActivity: (a) => activity.push(`${a.tool}:${a.ok}`),
  })
}

async function connect() {
  const [a, b] = InMemoryTransport.createLinkedPair()
  await makeServer().connect(a)
  const client = new Client({ name: "test", version: "0" })
  await client.connect(b)
  return client
}

const call = async (client: Client, name: string, args: Record<string, unknown> = {}) => {
  const res: any = await client.callTool({ name, arguments: args })
  return { isError: !!res.isError, text: res.content[0].text as string }
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "st-mcp-"))
  await writeFile(join(dir, "wb.schema.json"), schema)
  await writeFile(join(dir, "wb.data.json"), JSON.stringify(data))
  confirm = true
  asked = []
  approved = new Set()
  outside = await mkdtemp(join(tmpdir(), "st-out-"))
  activity.length = 0
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
  await rm(outside, { recursive: true, force: true })
})

const json = (r: { text: string }) => JSON.parse(r.text)
const read = async (f: string) => JSON.parse(await readFile(join(dir, f), "utf8"))

const EXPECTED = [
  "file_list", "file_open", "file_save_as", "file_delete",
  "workbook_get", "workbook_create",
  "workbook_add_rows", "workbook_update_rows", "workbook_remove_rows", "workbook_move_rows",
  "workbook_add_items", "workbook_update_items", "workbook_remove_items", "workbook_move_items",
  "workbook_read_block", "workbook_find", "workbook_validate", "workbook_import_csv", "workbook_export_csv",
  "schema_get", "schema_create", "schema_update_workbook",
  "schema_add_sheet", "schema_update_sheet", "schema_remove_sheet",
  "schema_add_table", "schema_update_table", "schema_remove_table",
  "schema_add_list", "schema_update_list", "schema_remove_list",
  "schema_add_fields", "schema_update_field", "schema_remove_fields",
].sort()

describe("tools", () => {
  it("exposes the schema and workbook tool set, with no way to change a workbook's structure", async () => {
    const client = await connect()
    const all = (await client.listTools()).tools
    expect(all.map((t) => t.name).sort()).toEqual(EXPECTED)
    expect(all.find((x) => x.name === "schema_add_fields")?.description).toMatch(/^\[schema\]/)
    expect(all.find((x) => x.name === "workbook_find")?.title).toBe("Workbook: Find")
    expect(all.some((t) => /^workbook_(add|update|remove)_(sheet|table|list|workbook)$/.test(t.name))).toBe(false)
  })

  it("lists by content, reads and validates against a named schema", async () => {
    const client = await connect()
    const list = json(await call(client, "file_list"))
    expect(list.map((f: any) => [f.file, f.kind])).toEqual([["wb.data.json", "workbook"], ["wb.schema.json", "schema"]])
    expect(json(await call(client, "workbook_get", { file: "wb.data.json" })).sheets[0].blocks[0]).toMatchObject({ name: "t", kind: "table", columns: ["ref", "amt"], rows: 2 })
    expect(json(await call(client, "workbook_read_block", { file: "wb.data.json", sheet: "s", block: "t", limit: 1 }))).toMatchObject({ total: 2, header: ["ref", "amt"], rows: [["P-1", 5]] })
    // no link: a schema must be named
    expect((await call(client, "workbook_validate", { file: "wb.data.json" })).isError).toBe(true)
    const v = json(await call(client, "workbook_validate", { file: "wb.data.json", schema_file: "wb.schema.json" }))
    expect(v.problemCount).toBe(2)
    expect((await call(client, "workbook_get", { file: "wb.schema.json" })).text).toMatch(/is a schema/)
  })

  it("edits rows: by name or array, coercion and problems only with a schema", async () => {
    const client = await connect()
    const w = { file: "wb.data.json", sheet: "s", table: "t" }
    const up = json(await call(client, "workbook_update_rows", { ...w, schema_file: "wb.schema.json", updates: [{ row: 1, values: { amt: "7", ref: "P-2" } }] }))
    expect(up.problemCount).toBe(0)
    expect((await read("wb.data.json")).sheets[0].blocks[0].rows[1]).toEqual(["P-2", 7])
    const add = json(await call(client, "workbook_add_rows", { ...w, schema_file: "wb.schema.json", rows: [["P-3", "9"], { ref: "bad", amt: "-3" }] }))
    expect(add).toMatchObject({ added: 2, firstNewRow: 2, problemCount: 2 })
    // without a schema nothing is checked
    expect(json(await call(client, "workbook_add_rows", { ...w, rows: [["zz", "-1"]] }))).toMatchObject({ schema: null, problemCount: 0 })
    expect((await call(client, "workbook_add_rows", { ...w, rows: [["only-one"]] })).isError).toBe(true)
    expect((await call(client, "workbook_add_rows", { ...w, rows: [{ nope: 1 }] })).text).toMatch(/Unknown column/)
    await call(client, "workbook_add_rows", { ...w, rows: [["P-0", 1]], at: 0 })
    expect((await read("wb.data.json")).sheets[0].blocks[0].rows[0]).toEqual(["P-0", 1])
    expect((await call(client, "workbook_update_rows", { ...w, updates: [{ row: 99, values: { amt: 1 } }] })).isError).toBe(true)
  })

  it("reorders rows and list items", async () => {
    const client = await connect()
    const w = { file: "wb.data.json", sheet: "s", table: "t" }
    await call(client, "workbook_add_rows", { ...w, rows: [["P-3", 3], ["P-4", 4]] })
    await call(client, "workbook_move_rows", { ...w, from: 0, count: 2, to: 2 })
    expect((await read("wb.data.json")).sheets[0].blocks[0].rows.map((r: any) => r[0])).toEqual(["P-3", "P-4", "P-1", "X-2"])
    expect((await call(client, "workbook_move_rows", { ...w, from: 3, count: 2, to: 0 })).isError).toBe(true)
    expect((await call(client, "workbook_move_rows", { ...w, from: 0, to: 9 })).isError).toBe(true)
    const d = await read("wb.data.json")
    d.sheets[0].blocks.push({ "@entity": "list", name: "l", items: [{ a: 1 }, { b: 2 }, { c: 3 }] })
    await writeFile(join(dir, "wb.data.json"), JSON.stringify(d))
    await call(client, "workbook_move_items", { file: "wb.data.json", sheet: "s", list: "l", from: 2, to: 0 })
    expect((await read("wb.data.json")).sheets[0].blocks[1].items).toEqual([{ c: 3 }, { a: 1 }, { b: 2 }])
    // values change, keys do not
    await call(client, "workbook_update_items", { file: "wb.data.json", sheet: "s", list: "l", updates: [{ index: 0, value: "9" }] })
    expect((await read("wb.data.json")).sheets[0].blocks[1].items[0]).toEqual({ c: 9 })
    expect((await call(client, "workbook_add_items", { file: "wb.data.json", sheet: "s", list: "t", items: [{ a: 1 }] })).text).toMatch(/table block, not a list/)
  })

  it("has no tool that adds, renames or removes sheets, tables, lists or columns in a workbook", async () => {
    const client = await connect()
    for (const name of ["data_add_sheet", "data_add_table", "workbook_add_table", "workbook_update_table", "workbook_remove_sheet", "workbook_update_workbook"])
      await expect(client.callTool({ name, arguments: { file: "wb.data.json" } })).resolves.toMatchObject({ isError: true })
    expect((await read("wb.data.json")).sheets).toHaveLength(1)
  })

  it("asks before removing and respects a refusal", async () => {
    const client = await connect()
    confirm = false
    for (const [name, args] of [
      ["workbook_remove_rows", { file: "wb.data.json", sheet: "s", table: "t", rows: [0] }],
      ["file_delete", { file: "wb.data.json" }],
    ] as const) expect((await call(client, name, args as any)).isError, name).toBe(true)
    expect((await read("wb.data.json")).sheets[0].blocks[0].rows).toHaveLength(2)
    expect(asked).toHaveLength(2)
    confirm = true
    expect(json(await call(client, "workbook_remove_rows", { file: "wb.data.json", sheet: "s", table: "t", rows: [0] }))).toEqual({ removed: 1, remaining: 1 })
    await call(client, "file_delete", { file: "wb.data.json" })
    expect(json(await call(client, "file_list")).map((f: any) => f.file)).toEqual(["wb.schema.json"])
    expect((await call(client, "file_delete", { file: join(outside, "x.json") })).text).toMatch(/Only files in the workspace/)
  })

  it("removes list items", async () => {
    const client = await connect()
    const d = await read("wb.data.json")
    d.sheets[0].blocks.push({ "@entity": "list", name: "l", items: [{ a: 1 }, { b: 2 }, { c: 3 }] })
    await writeFile(join(dir, "wb.data.json"), JSON.stringify(d))
    expect(json(await call(client, "workbook_remove_items", { file: "wb.data.json", sheet: "s", list: "l", items: [0, 2] }))).toEqual({ removed: 2, remaining: 1 })
  })

  it("finds names and values", async () => {
    const client = await connect()
    const r = json(await call(client, "workbook_find", { query: "p-" }))
    expect(r.total).toBe(1)
    expect(r.matches[0]).toMatchObject({ file: "wb.data.json", sheet: "s", block: "t", match: "cell", row: 0, column: "ref" })
    expect(json(await call(client, "workbook_find", { query: "amt" })).matches[0]).toMatchObject({ match: "column", column: "amt" })
    expect(json(await call(client, "workbook_find", { query: "^[PX]-\\d$", mode: "regex", column: "ref" })).total).toBe(2)
    expect(json(await call(client, "workbook_find", { query: "5", mode: "equals", column: "amt" })).matches[0]).toMatchObject({ row: 0 })
    expect(json(await call(client, "workbook_find", { query: "zzz" })).total).toBe(0)
    expect((await call(client, "workbook_find", { query: "(", mode: "regex" })).isError).toBe(true)
  })

  it("makes workbooks only from a schema, empty, asking before overwriting", async () => {
    const client = await connect()
    expect((await call(client, "workbook_create", { file: "x.data.json" })).isError).toBe(true)
    confirm = false
    expect((await call(client, "workbook_create", { schema_file: "wb.schema.json", file: "wb.data.json" })).isError).toBe(true)
    confirm = true
    expect((await call(client, "workbook_create", { schema_file: "wb.schema.json", file: "x.schema.json" })).isError).toBe(true)
    await call(client, "workbook_create", { schema_file: "wb.schema.json", file: "empty.data.json" })
    expect((await read("empty.data.json")).sheets[0].blocks[0]).toMatchObject({ header: ["ref", "amt"], rows: [] })
    // the name follows the schema's when no file is given, and replacing asked first
    expect((await call(client, "workbook_create", { schema_file: "wb.schema.json" })).isError).toBe(false)
    expect((await read("wb.data.json")).sheets[0].blocks[0].rows).toEqual([])
    expect((await call(client, "workbook_create", { schema_file: "wb.data.json" })).text).toMatch(/not a sheet-json schema/)
    // creating a schema is empty-only and never infers from a workbook
    expect((await call(client, "schema_create", { file: "blank.schema.json", name: "blank", sheets: ["one"] })).isError).toBe(false)
    expect((await call(client, "schema_create", { file: "q.schema.json", from_data_file: "wb.data.json" } as any)).isError).toBe(false)
    expect(activity).toContain("workbook_create:true")
  })

  it("keeps a workbook and a schema unlinked, even with matching names", async () => {
    const client = await connect()
    await call(client, "schema_add_sheet", { file: "wb.schema.json", name: "extra" })
    expect((await read("wb.data.json")).sheets).toHaveLength(1)
    await call(client, "workbook_add_rows", { file: "wb.data.json", sheet: "s", table: "t", rows: [["P-9", 1]] })
    expect(JSON.stringify(await read("wb.schema.json"))).toContain("extra")
    expect(JSON.stringify(await read("wb.schema.json"))).not.toContain("P-9")
  })

  it("opens and saves files in place, asking once per path", async () => {
    const client = await connect()
    const src = join(outside, "in.json")
    await writeFile(src, JSON.stringify({ ...data, name: "other" }))
    confirm = false
    expect((await call(client, "file_open", { path: src })).isError).toBe(true)
    expect(asked[0]).toContain(src)
    confirm = true
    expect(json(await call(client, "file_open", { path: src }))).toMatchObject({ file: src, kind: "workbook", workbook: "other" })
    asked.length = 0
    await call(client, "workbook_add_rows", { file: src, sheet: "s", table: "t", rows: [["P-7", 1]] })
    expect(asked).toHaveLength(0)
    expect(JSON.parse(await readFile(src, "utf8")).sheets[0].blocks[0].rows).toHaveLength(3)
    // nothing was copied into the workspace
    expect(json(await call(client, "file_list")).map((f: any) => f.file)).toEqual(["wb.data.json", "wb.schema.json"])
    // checks on open
    expect((await call(client, "file_open", { path: "relative.json" })).text).toMatch(/absolute/)
    await writeFile(join(outside, "a.txt"), "x")
    expect((await call(client, "file_open", { path: join(outside, "a.txt") })).text).toMatch(/\.json/)
    await writeFile(join(outside, "bad.json"), '{"a":1}')
    expect((await call(client, "file_open", { path: join(outside, "bad.json") })).isError).toBe(true)
    await writeFile(join(outside, "s.json"), schema)
    expect(json(await call(client, "file_open", { path: join(outside, "s.json") })).kind).toBe("schema")
    await call(client, "schema_add_sheet", { file: join(outside, "s.json"), name: "more" })
    expect(JSON.stringify(JSON.parse(await readFile(join(outside, "s.json"), "utf8")))).toContain("more")
    // save as copies, asking, and leaves the original
    const dest = join(outside, "copy.json")
    confirm = false
    expect((await call(client, "file_save_as", { file: "wb.data.json", to: dest })).isError).toBe(true)
    await expect(readFile(dest, "utf8")).rejects.toThrow()
    confirm = true
    await call(client, "file_save_as", { file: "wb.data.json", to: dest })
    expect(JSON.parse(await readFile(dest, "utf8")).name).toBe("wb")
  })

  it("imports CSV into an existing table only, and exports it", async () => {
    const client = await connect()
    const w = { file: "wb.data.json", sheet: "s", table: "t" }
    const csv = join(outside, "pay.csv")
    await writeFile(csv, 'amt,ref\r\n12,P-9\r\noops,"P-1,x"\r\n')
    const r = json(await call(client, "workbook_import_csv", { path: csv, ...w }))
    expect(r).toMatchObject({ imported: 2, rows: 4 })
    expect((await read("wb.data.json")).sheets[0].blocks[0].rows.slice(2)).toEqual([["P-9", 12], ["P-1,x", "oops"]])
    expect(json(await call(client, "workbook_import_csv", { path: csv, ...w, mode: "replace" })).rows).toBe(2)
    await writeFile(csv, "a,b,c\n1,2,3\n")
    expect((await call(client, "workbook_import_csv", { path: csv, ...w })).text).toMatch(/do not match/)
    expect((await call(client, "workbook_import_csv", { path: csv, ...w, has_header: false })).text).toMatch(/3 columns/)
    expect((await call(client, "workbook_import_csv", { path: csv, ...w, table: "nope" })).isError).toBe(true)
    const out = join(outside, "export.csv")
    await call(client, "workbook_export_csv", { ...w, block: "t", path: out })
    expect(await readFile(out, "utf8")).toBe('ref,amt\nP-9,12\n"P-1,x",oops\n')
  })

  it("edits schemas: sheets, blocks, fields, and validation follows", async () => {
    const client = await connect()
    const out = json(await call(client, "schema_get", { file: "wb.schema.json" }))
    expect(out.sheets[0].blocks[0]).toMatchObject({ name: "t", kind: "table", fields: [{ name: "ref", type: "string", pattern: "^P-" }, { name: "amt", type: "number", minimum: 0 }] })
    expect(JSON.parse((await call(client, "schema_get", { file: "wb.schema.json", format: "json_schema" })).text)["$schema"]).toBeTruthy()
    // relax a rule, then data validates cleaner
    await call(client, "schema_update_field", { file: "wb.schema.json", sheet: "s", block: "t", field: "amt", changes: { minimum: -10 } })
    await call(client, "schema_update_field", { file: "wb.schema.json", sheet: "s", block: "t", field: "ref", changes: { pattern: "" } })
    expect(json(await call(client, "workbook_validate", { file: "wb.data.json", schema_file: "wb.schema.json" })).problemCount).toBe(0)
    // add / rename / remove fields
    await call(client, "schema_add_fields", { file: "wb.schema.json", sheet: "s", block: "t", fields: [{ name: "note", required: true }] })
    await call(client, "schema_update_field", { file: "wb.schema.json", sheet: "s", block: "t", field: "note", changes: { name: "memo", type: "integer", enum: ["1", "2"] } })
    expect((await call(client, "schema_add_fields", { file: "wb.schema.json", sheet: "s", block: "t", fields: [{ name: "memo" }] })).text).toMatch(/already exists/)
    expect((await call(client, "schema_update_field", { file: "wb.schema.json", sheet: "s", block: "t", field: "memo", changes: { pattern: "(" } })).text).toMatch(/Invalid pattern/)
    expect((await call(client, "schema_update_field", { file: "wb.schema.json", sheet: "s", block: "t", field: "memo", changes: { minimum: 5, maximum: 1 } })).isError).toBe(true)
    let blk = json(await call(client, "schema_get", { file: "wb.schema.json" })).sheets[0].blocks[0]
    expect(blk.fields.map((f: any) => f.name)).toEqual(["ref", "amt", "memo"])
    expect(blk.fields[2]).toMatchObject({ type: "integer", required: true, enum: ["1", "2"] })
    // new sheet, table and list in the schema
    await call(client, "schema_add_sheet", { file: "wb.schema.json", name: "s2" })
    await call(client, "schema_add_table", { file: "wb.schema.json", sheet: "s2", name: "people", fields: [{ name: "name" }, { name: "age", type: "integer" }] })
    await call(client, "schema_add_list", { file: "wb.schema.json", sheet: "s2", name: "opts", fields: [{ name: "mode", enum: ["a", "b"] }] })
    await call(client, "schema_update_table", { file: "wb.schema.json", sheet: "s2", table: "people", new_name: "staff", description: "Who" })
    await call(client, "schema_update_list", { file: "wb.schema.json", sheet: "s2", list: "opts", new_name: "options" })
    expect((await call(client, "schema_update_list", { file: "wb.schema.json", sheet: "s2", list: "staff", new_name: "z" })).text).toMatch(/not a list/)
    await call(client, "schema_update_sheet", { file: "wb.schema.json", sheet: "s2", new_name: "extra" })
    await call(client, "schema_update_workbook", { file: "wb.schema.json", description: "Report" })
    const sch = json(await call(client, "schema_get", { file: "wb.schema.json" }))
    expect(sch.description).toBe("Report")
    expect(sch.sheets[1]).toMatchObject({ name: "extra", blocks: [{ name: "staff", kind: "table" }, { name: "options", kind: "list" }] })
    // the saved file is a normal sheet-json schema
    const saved = await read("wb.schema.json")
    expect(saved.properties.sheets.items.length ?? saved.properties.sheets.items).toBeTruthy()
    // removals ask first
    confirm = false
    for (const [name, args] of [
      ["schema_remove_fields", { file: "wb.schema.json", sheet: "s", block: "t", fields: ["memo"] }],
      ["schema_remove_table", { file: "wb.schema.json", sheet: "extra", table: "staff" }],
      ["schema_remove_list", { file: "wb.schema.json", sheet: "extra", list: "options" }],
      ["schema_remove_sheet", { file: "wb.schema.json", sheet: "extra" }],
    ] as const) expect((await call(client, name, args as any)).isError, name).toBe(true)
    confirm = true
    await call(client, "schema_remove_fields", { file: "wb.schema.json", sheet: "s", block: "t", fields: ["memo"] })
    await call(client, "schema_remove_table", { file: "wb.schema.json", sheet: "extra", table: "staff" })
    await call(client, "schema_remove_list", { file: "wb.schema.json", sheet: "extra", list: "options" })
    await call(client, "schema_remove_sheet", { file: "wb.schema.json", sheet: "extra" })
    blk = json(await call(client, "schema_get", { file: "wb.schema.json" }))
    expect(blk.sheets).toHaveLength(1)
    expect(blk.sheets[0].blocks[0].fields).toHaveLength(2)
    expect((await call(client, "schema_remove_fields", { file: "wb.schema.json", sheet: "s", block: "t", fields: ["ref", "amt"] })).text).toMatch(/at least one column/)
    expect((await call(client, "schema_get", { file: "wb.data.json" })).text).toMatch(/not a sheet-json schema/)
  })

  it("defines the keys of an object field, and validation checks values against them", async () => {
    const client = await connect()
    const args = { file: "wb.schema.json", sheet: "s", block: "t" }
    const address = { name: "address", type: "object", keys: [{ name: "city", required: true }, { name: "geo", type: "object", keys: [{ name: "lat", type: "number" }] }] }
    expect((await call(client, "schema_add_fields", { ...args, fields: [address] })).isError).toBe(false)
    const field = () => call(client, "schema_get", { file: "wb.schema.json" }).then((r) => json(r).sheets[0].blocks[0].fields[2])
    expect(await field()).toEqual({ name: "address", type: "object", keys: [{ name: "city", type: "string", required: true }, { name: "geo", type: "object", keys: [{ name: "lat", type: "number" }] }] })

    // A workbook value is checked against the keys.
    const table = { "@entity": "table", name: "t", header: ["ref", "amt", "address"], rows: [["P-1", 1, { geo: { lat: 1 } }], ["P-2", 2, { city: "Pune", geo: { lat: "north" } }]] }
    await writeFile(join(dir, "wb.data.json"), JSON.stringify({ ...data, sheets: [{ ...data.sheets[0], blocks: [table] }] }))
    const validated = await call(client, "workbook_validate", { file: "wb.data.json", schema_file: "wb.schema.json" })
    expect(validated.text).toMatch(/city: Value is required/)
    expect(validated.text).toMatch(/geo: lat: Expected number/)

    // Keys are refused on a field that is not an object, and twice in one object.
    expect((await call(client, "schema_add_fields", { ...args, fields: [{ name: "x", keys: [{ name: "a" }] }] })).text).toMatch(/must be object/)
    expect((await call(client, "schema_update_field", { ...args, field: "address", changes: { keys: [{ name: "a" }, { name: "a" }] } })).text).toMatch(/given twice/)
    // An empty array allows any object again; another type drops the keys.
    await call(client, "schema_update_field", { ...args, field: "address", changes: { keys: [] } })
    expect((await field()).keys).toBeUndefined()
    await call(client, "schema_update_field", { ...args, field: "address", changes: { keys: [{ name: "a" }] } })
    await call(client, "schema_update_field", { ...args, field: "address", changes: { type: "string" } })
    expect(await field()).toEqual({ name: "address", type: "string" })
  })

  it("sets what an array field holds, and validation checks the items", async () => {
    const client = await connect()
    const args = { file: "wb.schema.json", sheet: "s", block: "t" }
    expect((await call(client, "schema_add_fields", { ...args, fields: [{ name: "tags", type: "array", item_type: "integer" }] })).isError).toBe(false)
    const field = () => call(client, "schema_get", { file: "wb.schema.json" }).then((r) => json(r).sheets[0].blocks[0].fields[2])
    expect(await field()).toEqual({ name: "tags", type: "array", item_type: "integer" })
    const table = { "@entity": "table", name: "t", header: ["ref", "amt", "tags"], rows: [["P-1", 1, [1, "x"]]] }
    await writeFile(join(dir, "wb.data.json"), JSON.stringify({ ...data, sheets: [{ ...data.sheets[0], blocks: [table] }] }))
    expect((await call(client, "workbook_validate", { file: "wb.data.json", schema_file: "wb.schema.json" })).text).toMatch(/Item 2: Expected integer/)
    expect((await call(client, "schema_add_fields", { ...args, fields: [{ name: "x", item_type: "string" }] })).text).toMatch(/must be array/)
    await call(client, "schema_update_field", { ...args, field: "tags", changes: { item_type: "any" } })
    expect(await field()).toEqual({ name: "tags", type: "array" })
  })

  it("rejects file names that escape the workspace", async () => {
    const client = await connect()
    expect((await call(client, "workbook_read_block", { file: "../secret.json", sheet: "s", block: "t" })).isError).toBe(true)
    expect((await call(client, "schema_get", { file: "/etc/passwd" })).isError).toBe(true)
  })
})

describe("http transport", () => {
  let http: RunningHttp
  beforeEach(async () => {
    http = await startHttp({ token: "secret-token", preferredPort: 0, createServer: makeServer })
  })
  afterEach(() => http.close())

  const init = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "t", version: "0" } } }
  const headers = (extra: Record<string, string> = {}) => ({ "content-type": "application/json", accept: "application/json, text/event-stream", ...extra })

  it("requires the bearer token and a local host, and refuses browser origins", async () => {
    const post = (h: Record<string, string>) => fetch(http.url, { method: "POST", headers: headers(h), body: JSON.stringify(init) })
    expect((await post({})).status).toBe(401)
    expect((await post({ authorization: "Bearer nope" })).status).toBe(401)
    expect((await post({ authorization: "Bearer secret-token", origin: "https://evil.example" })).status).toBe(403)
    expect((await fetch(http.url, { method: "GET", headers: { authorization: "Bearer secret-token" } })).status).toBe(405)
    expect((await post({ authorization: "Bearer secret-token" })).status).toBe(200)
  })

  it("serves tools to a real MCP client", async () => {
    const client = new Client({ name: "t", version: "0" })
    await client.connect(new StreamableHTTPClientTransport(new URL(http.url), { requestInit: { headers: { authorization: "Bearer secret-token" } } }))
    expect((await client.listTools()).tools.length).toBe(EXPECTED.length)
    const list = await call(client, "file_list")
    expect(list.isError).toBe(false)
    await client.close()
  })

  it("keeps an approved path approved across requests, each served by a new server", async () => {
    const src = join(outside, "in.json")
    await writeFile(src, JSON.stringify(data))
    const client = new Client({ name: "t", version: "0" })
    await client.connect(new StreamableHTTPClientTransport(new URL(http.url), { requestInit: { headers: { authorization: "Bearer secret-token" } } }))
    expect((await call(client, "file_open", { path: src })).isError).toBe(false)
    expect((await call(client, "workbook_add_rows", { file: src, sheet: "s", table: "t", rows: [["P-7", 1]] })).isError).toBe(false)
    expect((await call(client, "workbook_add_rows", { file: src, sheet: "s", table: "t", rows: [["P-8", 2]] })).isError).toBe(false)
    expect(asked).toHaveLength(1)
    expect(JSON.parse(await readFile(src, "utf8")).sheets[0].blocks[0].rows).toHaveLength(4)
    await client.close()
  })
})

describe("the server that ships with the plugin", () => {
  it("keeps the keys of an object field when something else is edited", async () => {
    const def = (name: string) =>
      workbookToJsonSchemaText({
        name,
        sheets: [{ name: "s", blocks: [{ kind: "table", name: "t", columns: [{ name: "address", type: "object", properties: [{ name: "city", type: "string", required: true }, { name: "pin", type: "integer", required: true, nullable: true }] }] }] }],
      })
    await writeFile(join(dir, "o.schema.json"), def("before"))
    const client = new Client({ name: "test", version: "0" })
    const server = new URL("../../../../resources/plugins/sheet-builder/server/sheet-tools-mcp.mjs", import.meta.url).pathname
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [server], env: { ...(process.env as Record<string, string>), SHEET_TOOLS_WORKSPACE: dir } }))
    try {
      expect((await call(client, "schema_update_workbook", { file: "o.schema.json", new_name: "after" })).isError).toBe(false)
    } finally {
      await client.close()
    }
    expect(await read("o.schema.json")).toEqual(JSON.parse(def("after")))
  })

  it("starts from Codex's plugin cache and keeps its files in the project", async () => {
    const plugin = new URL("../../../../resources/plugins/sheet-builder/", import.meta.url).pathname
    const home = join(dir, "codex")
    await cp(join(plugin, "server"), join(home, "plugins/cache/sheet-json/sheet-builder/1.0.0/server"), { recursive: true })
    const project = join(dir, "project")
    await mkdir(project)
    const { mcpServers } = JSON.parse(await readFile(join(plugin, ".codex-plugin/mcp.json"), "utf8"))
    const client = new Client({ name: "test", version: "0" })
    await client.connect(new StdioClientTransport({ command: process.execPath, args: mcpServers["sheet-tools"].args, cwd: project, env: { CODEX_HOME: home } }))
    try {
      expect((await call(client, "schema_create", { name: "report" })).isError).toBe(false)
    } finally {
      await client.close()
    }
    expect(await readdir(join(project, "sheet-json"))).toEqual(["report.schema.json"])
  })
})
