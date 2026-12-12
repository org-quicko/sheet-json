import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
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
const activity: string[] = []

const makeServer = () => {
  const ws = new Workspace(dir)
  return createSheetToolsServer({ files: ws, writesAllowed: () => writes, confirmOverwrite: async () => confirm, onActivity: (a) => activity.push(`${a.tool}:${a.ok}`) })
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
  await writeFile(join(dir, "wb.json"), JSON.stringify(data))
  writes = false
  confirm = true
  activity.length = 0
})
afterEach(() => rm(dir, { recursive: true, force: true }))

describe("tools", () => {
  it("exposes the v1 tool set", async () => {
    const client = await connect()
    const names = (await client.listTools()).tools.map((t) => t.name).sort()
    expect(names).toEqual(["add_rows", "create_data_from_schema", "create_schema_from_data", "get_schema", "list_workbooks", "read_block", "update_cells", "validate_data"])
  })

  it("lists, reads and validates without write access", async () => {
    const client = await connect()
    const list = JSON.parse((await call(client, "list_workbooks")).text)
    expect(list.map((f: any) => f.file)).toEqual(["wb.json", "wb.schema.json"])
    const block = JSON.parse((await call(client, "read_block", { file: "wb.json", sheet: "s", block: "t", limit: 1 })).text)
    expect(block).toMatchObject({ total: 2, header: ["ref", "amt"], rows: [["P-1", 5]] })
    const v = JSON.parse((await call(client, "validate_data", { file: "wb.json" })).text)
    expect(v.problemCount).toBe(2)
    expect(v.schema).toBe("wb.schema.json")
  })

  it("refuses writes until enabled, then updates and validates", async () => {
    const client = await connect()
    const denied = await call(client, "update_cells", { file: "wb.json", sheet: "s", block: "t", updates: [{ row: 1, column: "amt", value: "7" }] })
    expect(denied.isError).toBe(true)
    expect(denied.text).toMatch(/Writes are disabled/)
    writes = true
    const ok = await call(client, "update_cells", { file: "wb.json", sheet: "s", block: "t", updates: [{ row: 1, column: "amt", value: "7" }, { row: 1, column: 0, value: "P-2" }] })
    expect(ok.isError).toBe(false)
    expect(JSON.parse(ok.text).problemCount).toBe(0)
    expect(JSON.parse(await readFile(join(dir, "wb.json"), "utf8")).sheets[0].blocks[0].rows[1]).toEqual(["P-2", 7])
  })

  it("adds rows with coercion and reports new problems", async () => {
    writes = true
    const client = await connect()
    const res = JSON.parse((await call(client, "add_rows", { file: "wb.json", sheet: "s", block: "t", rows: [["P-3", "9"], ["bad", "-3"]] })).text)
    expect(res).toMatchObject({ added: 2, firstNewRow: 2, problemCount: 2 })
    const bad = await call(client, "add_rows", { file: "wb.json", sheet: "s", block: "t", rows: [["only-one"]] })
    expect(bad.isError).toBe(true)
  })

  it("asks before overwriting and can infer or create files", async () => {
    writes = true
    const client = await connect()
    confirm = false
    const declined = await call(client, "create_schema_from_data", { data_file: "wb.json" })
    expect(declined.isError).toBe(true)
    confirm = true
    expect((await call(client, "create_schema_from_data", { data_file: "wb.json", schema_file: "inferred.schema.json" })).isError).toBe(false)
    expect(JSON.parse(await readFile(join(dir, "inferred.schema.json"), "utf8")).properties.name.enum).toEqual(["wb"])
    expect((await call(client, "create_data_from_schema", { schema_file: "wb.schema.json", file: "empty.json" })).isError).toBe(false)
    expect(activity).toContain("create_data_from_schema:true")
  })

  it("rejects file names that escape the workspace", async () => {
    const client = await connect()
    expect((await call(client, "read_block", { file: "../secret.json", sheet: "s", block: "t" })).isError).toBe(true)
    expect((await call(client, "get_schema", { file: "/etc/passwd" })).isError).toBe(true)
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
    expect((await client.listTools()).tools.length).toBe(8)
    const list = await call(client, "list_workbooks")
    expect(list.isError).toBe(false)
    await client.close()
  })
})
