import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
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
const exported: string[] = []
const platform = {
  listFiles: async () => [...files.keys()],
  readFile: async (name: string) => files.get(name)!,
  writeFile: async (name: string, text: string) => void files.set(name, text),
  createFile: async (name: string, text: string) => {
    if (files.has(name)) return false
    await platform.writeFile(name, text)
    return true
  },
  renameFile: async (from: string, to: string) => {
    if (files.has(to)) return false
    files.set(to, files.get(from)!)
    files.delete(from)
    return true
  },
  deleteFile: async (name: string) => void files.delete(name),
  exportFile: async (name: string, text: string) => (exported.push(text), name),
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
  exported.length = 0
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

/** Answers every question of the app, and keeps them. */
const asked: string[] = []
const answer = (yes: boolean) => vi.stubGlobal("window", { confirm: (q: string) => (asked.push(q), yes) })
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  asked.length = 0
})
const book = (value: string) => dataText.replace('"old"', JSON.stringify(value))
const shown = (file: string) => (useStore.getState().docs[file]!.data!.sheets[0]!.blocks[0] as { rows: unknown[][] }).rows[0]![0]
const inFile = (file: string) => JSON.parse(files.get(file)!).sheets[0].blocks[0].rows[0][0]
const open = async (file: string, value: string) => void (await modeler().importText(file, book(value)))
const type = (file: string, value: string) => useStore.getState().mutateBlock(file, 0, 0, (b) => void ((b as { rows: unknown[][] }).rows[0]![0] = value))
const saveAs = async (name: string) => {
  await modeler().saveAs()
  await useStore.getState().prompt!.onSubmit(name)
}
const storageFull = () => vi.spyOn(platform, "writeFile").mockRejectedValue(new Error("storage is full"))

describe("Save as over a workbook that is open with changes", () => {
  it("shows and keeps the new content", async () => {
    answer(true)
    await open("b.data.json", "b")
    type("b.data.json", "b2")
    await open("a.data.json", "a")
    type("a.data.json", "a2")
    await saveAs("b")
    expect(shown("b.data.json")).toBe("a2")
    await modeler().saveAll()
    expect([inFile("a.data.json"), inFile("b.data.json")]).toEqual(["a", "a2"])
  })
})

describe("a change made while Save as writes the file", () => {
  it("stays, as an unsaved change of the new file", async () => {
    await open("a.data.json", "a")
    const { writeFile } = platform
    vi.spyOn(platform, "writeFile").mockImplementationOnce(async (name, text) => {
      type("a.data.json", "late")
      await writeFile(name, text)
    })
    await saveAs("b")
    expect(shown("b.data.json")).toBe("late")
    expect(useStore.getState().docs["b.data.json"]!.dirty).toBe(true)
  })
})

describe("a save that fails", () => {
  it("stops a rename and keeps the changes", async () => {
    await open("w.data.json", "x")
    type("w.data.json", "y")
    storageFull()
    await modeler().rename("w.data.json", "renamed")
    expect([...files.keys()]).toEqual(["w.data.json"])
    expect(shown("w.data.json")).toBe("y")
    expect(useStore.getState().toasts.map((t) => t.message)).not.toContain("Saved")
  })

  it("keeps the schema with unsaved changes on screen", async () => {
    files.set("next.schema.json", loose)
    await modeler().importText("rules.schema.json", strict, { expect: "schema" })
    modeler().edit({ t: "renameSheet", sheet: "s", to: "s2" })
    storageFull()
    await modeler().openSchema("next.schema.json")
    expect(modeler().schema).toMatchObject({ file: "rules.schema.json", dirty: true })
  })
})

describe("an import of a workbook that cannot be opened", () => {
  it("leaves the file of that name as it was", async () => {
    answer(true)
    await open("w.data.json", "good")
    const before = files.get("w.data.json")
    expect(await modeler().importText("w.data.json", dataText.replace('[["old"]]', "[null]"))).toBe(false)
    expect(files.get("w.data.json")).toBe(before)
    expect(said()).toContain("Row 1")
  })
})

describe("a file that another tab changed", () => {
  it("is not replaced by an import without a question", async () => {
    answer(false)
    files.set("w.data.json", book("theirs")) // this tab has not listed it
    expect(await modeler().importText("w.data.json", book("mine"))).toBe(false)
    expect(asked).toHaveLength(1)
    expect(inFile("w.data.json")).toBe("theirs")
  })

  it("is not replaced by a save without a question", async () => {
    answer(false)
    await open("w.data.json", "x")
    type("w.data.json", "mine")
    files.set("w.data.json", book("theirs"))
    await modeler().saveAll()
    expect(asked).toHaveLength(1)
    expect(inFile("w.data.json")).toBe("theirs")
    expect(shown("w.data.json")).toBe("mine")
  })

  it("is shown as it is now when it is opened again", async () => {
    await open("w.data.json", "x")
    files.set("w.data.json", book("theirs"))
    await modeler().openData("w.data.json")
    expect(shown("w.data.json")).toBe("theirs")
  })

  it("keeps the unsaved changes to a schema when it was deleted", async () => {
    await modeler().importText("rules.schema.json", strict, { expect: "schema" })
    modeler().edit({ t: "renameSheet", sheet: "s", to: "s2" })
    files.delete("rules.schema.json")
    await modeler().refresh()
    expect(modeler().schema?.def.sheets[0]!.name).toBe("s2")
    await modeler().saveAll()
    expect(files.get("rules.schema.json")).toContain("s2")
  })
})

describe("a download for a dialog that was closed", () => {
  it("is not imported", async () => {
    await modeler().openLinks({ data: DATA_URL })
    expect(await modeler().importUrl(SCHEMA_URL, { to: { check: "w.data.json" }, wanted: () => false })).toBe(false)
    expect(checked().checkedBy).toBeUndefined()
  })
})

describe("an export of a schema without changes", () => {
  it("is the text that was imported", async () => {
    const text = JSON.stringify({ $id: "https://x.test/rules", ...JSON.parse(strict) })
    await modeler().importText("rules.schema.json", text, { expect: "schema" })
    await modeler().exportSchema()
    expect(exported).toEqual([text])
  })
})

describe("a pasted workbook with the name of a schema file", () => {
  it("is stored as a workbook", async () => {
    await modeler().importText("", dataText.replace('"name":"w"', '"name":"report.schema.json"'))
    expect([...files.keys()]).toEqual(["report.data.json"])
  })
})
