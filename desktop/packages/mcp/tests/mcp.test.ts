import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"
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
let writes = false
let confirm = true
let asked: string[] = []
let outside: string
const activity: string[] = []

const makeServer = () => {
  const ws = new Workspace(dir)
  return createSheetToolsServer({
    files: ws,
    external: { read: (p) => readFile(p, "utf8"), write: (p, t) => writeFile(p, t, "utf8") },
    writesAllowed: () => writes,
    confirm: async (m) => (asked.push(m), confirm),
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
  writes = false
  confirm = true
  asked = []
  outside = await mkdtemp(join(tmpdir(), "st-out-"))
  activity.length = 0
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
  await rm(outside, { recursive: true, force: true })
})

const json = (r: { text: string }) => JSON.parse(r.text)
const read = async (f: string) => JSON.parse(await readFile(join(dir, f), "utf8"))

describe("tools", () => {
  it("exposes a consistent tool set", async () => {
    const client = await connect()
    const names = (await client.listTools()).tools.map((t) => t.name).sort()
    expect(names).toEqual(
      [
        "file_list", "file_delete", "file_import", "file_export",
        "data_get_workbook", "data_create_workbook", "data_update_workbook",
        "data_add_sheet", "data_update_sheet", "data_remove_sheet",
        "data_add_table", "data_update_table", "data_remove_table", "data_add_rows", "data_update_rows", "data_remove_rows",
        "data_add_list", "data_update_list", "data_remove_list", "data_add_items", "data_update_items", "data_remove_items",
        "data_read_block", "data_find", "data_validate", "data_import_csv", "data_export_csv",
        "schema_get", "schema_create", "schema_update_workbook",
        "schema_add_sheet", "schema_update_sheet", "schema_remove_sheet",
        "schema_add_table", "schema_update_table", "schema_remove_table",
        "schema_add_list", "schema_update_list", "schema_remove_list",
        "schema_add_fields", "schema_update_field", "schema_remove_fields", "schema_attach",
      ].sort(),
    )
    const all = (await client.listTools()).tools
    expect(all.find((x) => x.name === "schema_add_fields")?.description).toMatch(/^\[schema\]/)
    expect(all.find((x) => x.name === "data_find")?.title).toBe("Data: Find")
  })

  it("lists, reads and validates without write access", async () => {
    const client = await connect()
    const list = json(await call(client, "file_list"))
    expect(list.map((f: any) => f.file)).toEqual(["wb.data.json", "wb.schema.json"])
    expect(json(await call(client, "data_get_workbook", { file: "wb.data.json" })).sheets[0].blocks[0]).toMatchObject({ name: "t", kind: "table", columns: ["ref", "amt"], rows: 2 })
    expect(json(await call(client, "data_read_block", { file: "wb.data.json", sheet: "s", block: "t", limit: 1 }))).toMatchObject({ total: 2, header: ["ref", "amt"], rows: [["P-1", 5]] })
    const v = json(await call(client, "data_validate", { file: "wb.data.json" }))
    expect(v.problemCount).toBe(2)
    expect(v.schema).toBe("wb.schema.json")
  })

  it("refuses every write until enabled", async () => {
    const client = await connect()
    for (const [name, args] of [
      ["data_update_rows", { file: "wb.data.json", sheet: "s", table: "t", updates: [{ row: 0, values: { amt: 1 } }] }],
      ["data_add_sheet", { file: "wb.data.json", name: "x" }],
      ["file_delete", { file: "wb.data.json" }],
      ["file_import", { path: join(outside, "a.json") }],
    ] as const) {
      const r = await call(client, name, args as any)
      expect(r.isError, name).toBe(true)
      expect(r.text).toMatch(/Writes are disabled/)
    }
  })

  it("edits tables: rows by name or array, coercion and problems", async () => {
    writes = true
    const client = await connect()
    const up = json(await call(client, "data_update_rows", { file: "wb.data.json", sheet: "s", table: "t", updates: [{ row: 1, values: { amt: "7", ref: "P-2" } }] }))
    expect(up.problemCount).toBe(0)
    expect((await read("wb.data.json")).sheets[0].blocks[0].rows[1]).toEqual(["P-2", 7])
    const add = json(await call(client, "data_add_rows", { file: "wb.data.json", sheet: "s", table: "t", rows: [["P-3", "9"], { ref: "bad", amt: "-3" }] }))
    expect(add).toMatchObject({ added: 2, firstNewRow: 2, problemCount: 2 })
    expect((await call(client, "data_add_rows", { file: "wb.data.json", sheet: "s", table: "t", rows: [["only-one"]] })).isError).toBe(true)
    expect((await call(client, "data_add_rows", { file: "wb.data.json", sheet: "s", table: "t", rows: [{ nope: 1 }] })).text).toMatch(/Unknown column/)
    await call(client, "data_add_rows", { file: "wb.data.json", sheet: "s", table: "t", rows: [["P-0", 1]], at: 0 })
    expect((await read("wb.data.json")).sheets[0].blocks[0].rows[0]).toEqual(["P-0", 1])
    expect((await call(client, "data_update_rows", { file: "wb.data.json", sheet: "s", table: "t", updates: [{ row: 99, values: { amt: 1 } }] })).isError).toBe(true)
  })

  it("adds, renames and removes sheets, tables, columns and lists", async () => {
    writes = true
    const client = await connect()
    await call(client, "data_add_sheet", { file: "wb.data.json", name: "s2" })
    expect((await call(client, "data_add_sheet", { file: "wb.data.json", name: "s2" })).text).toMatch(/already exists/)
    await call(client, "data_add_table", { file: "wb.data.json", sheet: "s2", name: "people", columns: ["name", "age"], rows: [{ name: "A", age: "3" }] })
    await call(client, "data_update_table", { file: "wb.data.json", sheet: "s2", table: "people", new_name: "staff", rename_columns: { age: "years" }, add_columns: [{ name: "team", default: "x" }] })
    let wb = await read("wb.data.json")
    expect(wb.sheets[1].blocks[0]).toMatchObject({ name: "staff", header: ["name", "years", "team"], rows: [["A", 3, "x"]] })
    await call(client, "data_add_list", { file: "wb.data.json", sheet: "s2", name: "opts", items: [{ k: 1 }] })
    await call(client, "data_add_items", { file: "wb.data.json", sheet: "s2", list: "opts", items: [{ b: "2" }, { c: true }] })
    await call(client, "data_update_items", { file: "wb.data.json", sheet: "s2", list: "opts", updates: [{ index: 0, key: "a" }, { index: 1, value: "z" }] })
    await call(client, "data_update_list", { file: "wb.data.json", sheet: "s2", list: "opts", new_name: "options" })
    wb = await read("wb.data.json")
    expect(wb.sheets[1].blocks[1]).toMatchObject({ name: "options", items: [{ a: 1 }, { b: "z" }, { c: true }] })
    await call(client, "data_update_sheet", { file: "wb.data.json", sheet: "s2", new_name: "extra" })
    await call(client, "data_update_workbook", { file: "wb.data.json", new_name: "renamed" })
    expect((await read("wb.data.json")).name).toBe("renamed")
    // wrong kind of block is explained
    expect((await call(client, "data_add_items", { file: "wb.data.json", sheet: "extra", list: "staff", items: [{ a: 1 }] })).text).toMatch(/table block, not a list/)
  })

  it("asks before removing and respects a refusal", async () => {
    writes = true
    const client = await connect()
    confirm = false
    for (const [name, args] of [
      ["data_remove_rows", { file: "wb.data.json", sheet: "s", table: "t", rows: [0] }],
      ["data_remove_table", { file: "wb.data.json", sheet: "s", table: "t" }],
      ["data_remove_sheet", { file: "wb.data.json", sheet: "s" }],
      ["file_delete", { file: "wb.data.json" }],
      ["data_update_table", { file: "wb.data.json", sheet: "s", table: "t", remove_columns: ["amt"] }],
    ] as const) expect((await call(client, name, args as any)).isError, name).toBe(true)
    expect((await read("wb.data.json")).sheets[0].blocks[0].rows).toHaveLength(2)
    expect(asked).toHaveLength(5)
    confirm = true
    expect(json(await call(client, "data_remove_rows", { file: "wb.data.json", sheet: "s", table: "t", rows: [0] }))).toEqual({ removed: 1, remaining: 1 })
    await call(client, "data_remove_table", { file: "wb.data.json", sheet: "s", table: "t" })
    expect((await read("wb.data.json")).sheets[0].blocks).toHaveLength(0)
    await call(client, "data_remove_sheet", { file: "wb.data.json", sheet: "s" })
    await call(client, "file_delete", { file: "wb.data.json" })
    expect(json(await call(client, "file_list")).map((f: any) => f.file)).toEqual(["wb.schema.json"])
  })

  it("removes list items", async () => {
    writes = true
    const client = await connect()
    await call(client, "data_add_list", { file: "wb.data.json", sheet: "s", name: "l", items: [{ a: 1 }, { b: 2 }, { c: 3 }] })
    expect(json(await call(client, "data_remove_items", { file: "wb.data.json", sheet: "s", list: "l", items: [0, 2] }))).toEqual({ removed: 2, remaining: 1 })
    await call(client, "data_remove_list", { file: "wb.data.json", sheet: "s", list: "l" })
    expect((await read("wb.data.json")).sheets[0].blocks).toHaveLength(1)
  })

  it("finds names and values", async () => {
    const client = await connect()
    const r = json(await call(client, "data_find", { query: "p-" }))
    expect(r.total).toBe(1)
    expect(r.matches[0]).toMatchObject({ file: "wb.data.json", sheet: "s", block: "t", match: "cell", row: 0, column: "ref" })
    expect(json(await call(client, "data_find", { query: "amt" })).matches[0]).toMatchObject({ match: "column", column: "amt" })
    expect(json(await call(client, "data_find", { query: "^[PX]-\\d$", mode: "regex", column: "ref" })).total).toBe(2)
    expect(json(await call(client, "data_find", { query: "5", mode: "equals", column: "amt" })).matches[0]).toMatchObject({ row: 0 })
    expect(json(await call(client, "data_find", { query: "zzz" })).total).toBe(0)
    expect((await call(client, "data_find", { query: "(", mode: "regex" })).isError).toBe(true)
  })

  it("creates workbooks and schemas, asking before overwriting", async () => {
    writes = true
    const client = await connect()
    confirm = false
    expect((await call(client, "schema_create", { from_data_file: "wb.data.json" })).isError).toBe(true)
    expect((await call(client, "data_create_workbook", { file: "wb.data.json" })).isError).toBe(true)
    confirm = true
    expect((await call(client, "schema_create", { from_data_file: "wb.data.json", file: "inferred.schema.json" })).isError).toBe(false)
    expect((await read("inferred.schema.json")).properties.name.enum).toEqual(["wb"])
    await call(client, "data_create_workbook", { file: "empty.data.json", schema_file: "wb.schema.json" })
    expect((await read("empty.data.json")).sheets[0].blocks[0]).toMatchObject({ header: ["ref", "amt"], rows: [] })
    await call(client, "data_create_workbook", { file: "plain.data.json", name: "plain", sheets: ["a", "b"] })
    expect((await read("plain.data.json")).sheets.map((s: any) => s.name)).toEqual(["a", "b"])
    await call(client, "data_create_workbook", { file: "legacy.json", sheets: ["a"] })
    // name prefixes carry over in both directions
    expect((await call(client, "data_create_workbook", { schema_file: "wb.schema.json" })).isError).toBe(false)
    expect((await read("wb.data.json")).sheets[0].blocks[0].rows).toEqual([])
    await call(client, "schema_create", { from_data_file: "legacy.data.json" })
    expect((await read("legacy.schema.json")).properties).toBeDefined()
    expect((await read("legacy.data.json")).name).toBe("legacy")
    expect(activity).toContain("data_create_workbook:true")
  })

  it("keeps a data file's own schema next to it and in step with the data", async () => {
    writes = true
    confirm = true
    const client = await connect()
    await call(client, "data_create_workbook", { file: "own.data.json", name: "own", sheets: ["s"] })
    expect((await call(client, "schema_attach", { file: "own.data.json", schema_file: "wb.schema.json" })).isError).toBe(false)
    // the schema is copied beside the data, the original is untouched, and the data gains what the schema describes
    expect((await read("own.schema.json")).properties.name.enum).toEqual(["own"])
    expect((await read("own.data.json")).sheets.some((s: any) => s.blocks.some((b: any) => b.name === "t"))).toBe(true)
    // a structural change to the data reaches that schema (and only that one)
    await call(client, "data_add_table", { file: "own.data.json", sheet: "s", name: "extra", columns: ["a"], rows: [] })
    expect(JSON.stringify(await read("own.schema.json"))).toContain("extra")
    expect(JSON.stringify(await read("wb.schema.json"))).not.toContain("extra")
  })

  it("imports and exports through the file system, always asking", async () => {
    writes = true
    const client = await connect()
    const src = join(outside, "in.json")
    await writeFile(src, JSON.stringify({ ...data, name: "other" }))
    confirm = false
    expect((await call(client, "file_import", { path: src })).isError).toBe(true)
    expect(asked[0]).toContain(src)
    confirm = true
    expect(json(await call(client, "file_import", { path: src }))).toMatchObject({ file: "other.data.json", kind: "data", workbook: "other" })
    expect((await call(client, "file_import", { path: "relative.json" })).text).toMatch(/absolute/)
    await writeFile(join(outside, "bad.json"), '{"a":1}')
    expect((await call(client, "file_import", { path: join(outside, "bad.json") })).isError).toBe(true)
    await writeFile(join(outside, "s.json"), schema)
    expect(json(await call(client, "file_import", { path: join(outside, "s.json"), file: "copy.schema.json" })).kind).toBe("schema")

    const dest = join(outside, "out.json")
    confirm = false
    expect((await call(client, "file_export", { file: "wb.data.json", path: dest })).isError).toBe(true)
    await expect(readFile(dest, "utf8")).rejects.toThrow()
    confirm = true
    await call(client, "file_export", { file: "wb.data.json", path: dest })
    expect(JSON.parse(await readFile(dest, "utf8")).name).toBe("wb")
  })

  it("imports and exports CSV", async () => {
    writes = true
    const client = await connect()
    const csv = join(outside, "pay.csv")
    await writeFile(csv, 'ref,amt\r\nP-9,12\r\n"P-1,x",oops\r\n')
    const r = json(await call(client, "data_import_csv", { path: csv, file: "wb.data.json", sheet: "s", table: "pay" }))
    expect(r.rows).toBe(2)
    expect((await read("wb.data.json")).sheets[0].blocks[1]).toMatchObject({ name: "pay", rows: [["P-9", 12], ["P-1,x", "oops"]] })
    expect((await call(client, "data_import_csv", { path: csv, file: "wb.data.json", sheet: "s", table: "pay" })).text).toMatch(/replace: true/)
    expect((await call(client, "data_import_csv", { path: csv, file: "wb.data.json", sheet: "s", table: "pay", replace: true })).isError).toBe(false)
    await call(client, "data_import_csv", { path: csv, file: "fresh.data.json", sheet: "new", table: "t", has_header: false })
    expect((await read("fresh.data.json")).sheets[0].blocks[0].header).toEqual(["column_1", "column_2"])
    const out = join(outside, "export.csv")
    await mkdir(outside, { recursive: true })
    await call(client, "data_export_csv", { file: "wb.data.json", sheet: "s", block: "pay", path: out })
    expect(await readFile(out, "utf8")).toBe('ref,amt\nP-9,12\n"P-1,x",oops\n')
  })

  it("edits schemas: sheets, blocks, fields, and validation follows", async () => {
    writes = true
    const client = await connect()
    const out = json(await call(client, "schema_get", { file: "wb.schema.json" }))
    expect(out.sheets[0].blocks[0]).toMatchObject({ name: "t", kind: "table", fields: [{ name: "ref", type: "string", pattern: "^P-" }, { name: "amt", type: "number", minimum: 0 }] })
    expect(JSON.parse((await call(client, "schema_get", { file: "wb.schema.json", format: "json_schema" })).text)["$schema"]).toBeTruthy()
    // relax a rule, then data validates cleaner
    await call(client, "schema_update_field", { file: "wb.schema.json", sheet: "s", block: "t", field: "amt", changes: { minimum: -10 } })
    await call(client, "schema_update_field", { file: "wb.schema.json", sheet: "s", block: "t", field: "ref", changes: { pattern: "" } })
    expect(json(await call(client, "data_validate", { file: "wb.data.json" })).problemCount).toBe(0)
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
    expect((await call(client, "schema_get", { file: "wb.data.json" })).isError).toBe(true)
  })

  it("creates schemas empty or from data", async () => {
    writes = true
    const client = await connect()
    await call(client, "schema_create", { file: "blank.schema.json", name: "blank", sheets: ["one"] })
    expect(json(await call(client, "schema_get", { file: "blank.schema.json" }))).toMatchObject({ workbook: "blank", sheets: [{ name: "one", blocks: [] }] })
    expect((await call(client, "schema_create", { file: "wb.data.json", name: "x" })).isError).toBe(true)
  })

  it("rejects file names that escape the workspace", async () => {
    const client = await connect()
    expect((await call(client, "data_read_block", { file: "../secret.json", sheet: "s", block: "t" })).isError).toBe(true)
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
    expect((await client.listTools()).tools.length).toBe(43)
    const list = await call(client, "file_list")
    expect(list.isError).toBe(false)
    await client.close()
  })
})
