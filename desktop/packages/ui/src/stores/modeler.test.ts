import { beforeEach, describe, expect, it, vi } from "vitest"
import { workbookToJsonSchemaText } from "@sheet-tools/core"
import type { Platform } from "#lib/platform"
import { validateDoc } from "#lib/workbook"
import { useStore } from "./workspace"
import { useModeler } from "./modeler"

const schemaOf = (type: "integer" | "string") => workbookToJsonSchemaText({ name: "w", sheets: [{ name: "s", blocks: [{ kind: "table", name: "t", columns: [{ name: "age", type }] }] }] }) + "\n"
const strict = schemaOf("integer")
const loose = schemaOf("string")
const dataText = JSON.stringify({ "@entity": "workbook", name: "w", sheets: [{ "@entity": "sheet", name: "s", blocks: [{ "@entity": "table", name: "t", header: ["age"], rows: [["old"]] }] }] })
const WRONG = ["Expected integer, got string"]

/** The workspace, in memory, and what each address of a link answers. */
const files = new Map<string, string>()
const web = new Map<string, string>()
const platform = {
  listFiles: async () => [...files.keys()],
  readFile: async (name: string) => files.get(name)!,
  writeFile: async (name: string, text: string) => void files.set(name, text),
  deleteFile: async (name: string) => void files.delete(name),
  fetchText: async (url: string) => {
    if (!web.has(url)) throw new Error("answered 404")
    return web.get(url)!
  },
} as unknown as Platform

const SCHEMA_URL = "https://x.test/rules.schema.json"
const DATA_URL = "https://x.test/w.data.json"
const modeler = () => useModeler.getState()
const checked = () => useStore.getState().docs["w.data.json"]!
const problems = (file = "w.data.json") => validateDoc(useStore.getState().docs[file]!).map((i) => i.message)
const said = () => useStore.getState().toasts.map((t) => t.message).join()

beforeEach(async () => {
  files.clear()
  web.clear()
  web.set(SCHEMA_URL, strict)
  web.set(DATA_URL, dataText)
  useStore.setState({ platform, files: [], docs: {}, toasts: [], prompt: null, active: null })
  useModeler.setState({ schema: null, sel: null, dataFile: null, view: "schema", nav: "schema" })
})

describe("a link with a schema and a workbook", () => {
  it("checks the workbook and does not keep the schema", async () => {
    await modeler().openLinks({ schema: SCHEMA_URL, data: DATA_URL })
    expect(problems()).toEqual(WRONG)
    expect([...files.keys()]).toEqual(["w.data.json"])
    expect(modeler().schema).toBeNull()
  })

  it("does not keep the schema when the workbook cannot be had", async () => {
    web.delete(DATA_URL)
    await modeler().openLinks({ schema: SCHEMA_URL, data: DATA_URL })
    expect(said()).toContain("answered 404")
    expect([...files.keys()]).toEqual([])
  })
})

describe("a schema of the Schemas part", () => {
  it("is not followed by a check of the same file name", async () => {
    await modeler().openLinks({ data: DATA_URL })
    await modeler().importText("rules.schema.json", loose, { expect: "schema" })
    modeler().showImport("schema", true)
    await modeler().importText("rules.schema.json", strict, modeler().importing!)
    expect(problems()).toEqual(WRONG)
    expect(files.get("rules.schema.json")).toBe(loose)

    modeler().edit({ t: "renameSheet", sheet: "s", to: "s2" })
    await modeler().saveAll(true)
    await modeler().syncWorkspace()
    expect(problems()).toEqual(WRONG)
  })
})

describe("an import of a schema with no expected kind", () => {
  it("checks the open workbook when Workbooks is selected", async () => {
    await modeler().openLinks({ data: DATA_URL })
    await modeler().importText("rules.schema.json", strict)
    expect(problems()).toEqual(WRONG)
    expect([...files.keys()]).toEqual(["w.data.json"])
  })

  it("imports nothing when no workbook is open", async () => {
    modeler().showNav("data") // the main view is still on Schemas
    expect(await modeler().importText("rules.schema.json", strict)).toBe(false)
    expect(said()).toContain("Open a workbook first")
    expect([...files.keys()]).toEqual([])
  })
})

describe("an import of a schema when the rail and the main view differ", () => {
  it("goes into Schemas when Schemas is selected and a workbook is on screen", async () => {
    await modeler().openLinks({ data: DATA_URL })
    modeler().showNav("schema")
    await modeler().importText("rules.schema.json", strict)
    expect(files.get("rules.schema.json")).toBe(strict)
    expect(checked().checkedBy).toBeUndefined()
  })

  it("checks the open workbook when Workbooks is selected and a schema is on screen", async () => {
    await modeler().openLinks({ data: DATA_URL })
    await modeler().importText("kept.schema.json", loose, { expect: "schema" })
    modeler().showNav("data")
    await modeler().importText("rules.schema.json", strict)
    expect(problems()).toEqual(WRONG)
    expect(files.has("rules.schema.json")).toBe(false)
  })
})

describe("a schema that arrives for a check", () => {
  const arrive = () => modeler().importText("rules.schema.json", strict, { to: { check: "w.data.json" } })
  beforeEach(async () => await modeler().openLinks({ data: DATA_URL }))

  it("is refused when the workbook was closed", async () => {
    modeler().closeEditor()
    expect(await arrive()).toBe(false)
    expect(said()).toContain("is no longer open")
    expect(modeler().dataFile).toBeNull()
  })

  it("is refused when the workbook was renamed", async () => {
    await modeler().rename("w.data.json", "renamed")
    expect(await arrive()).toBe(false)
    expect(said()).toContain("is no longer open")
    expect(useStore.getState().docs["renamed.data.json"]!.checkedBy).toBeUndefined()
  })

  it("does not jump back from another workbook", async () => {
    await modeler().importText("other.data.json", dataText)
    expect(await arrive()).toBe(true)
    expect(modeler().dataFile).toBe("other.data.json")
    expect(problems()).toEqual(WRONG)
  })
})

describe("a rename of a checked workbook", () => {
  it("keeps the check", async () => {
    await modeler().openLinks({ schema: SCHEMA_URL, data: DATA_URL })
    await modeler().rename("w.data.json", "renamed")
    expect(problems("renamed.data.json")).toEqual(WRONG)
  })
})

describe("Save as of a checked workbook", () => {
  it("keeps the check as it is when the name is confirmed", async () => {
    await modeler().openLinks({ schema: SCHEMA_URL, data: DATA_URL })
    await modeler().saveAs()
    await modeler().importText("rules.schema.json", loose, { to: { check: "w.data.json" } }) // arrives while the name is asked for
    useStore.getState().prompt!.onSubmit("copy")
    await vi.waitFor(() => expect(modeler().dataFile).toBe("copy.data.json"))
    await vi.waitFor(() => expect(useStore.getState().docs["copy.data.json"]!.checkedBy?.def).toBeDefined())
    expect(problems("copy.data.json")).toEqual([])
  })
})

describe("a change of the files under the app", () => {
  it("leaves the open schema as it was when the new text is not a schema", async () => {
    await modeler().openLinks({ schema: SCHEMA_URL })
    const before = modeler().schema
    files.set("rules.schema.json", dataText)
    await modeler().syncWorkspace()
    expect(said()).toContain("Could not read rules.schema.json")
    expect(modeler().schema).toBe(before)
  })
})
