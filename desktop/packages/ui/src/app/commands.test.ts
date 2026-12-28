import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { workbookToJsonSchemaText } from "@sheet-tools/core"
import type { Platform } from "#lib/platform"
import { useModeler } from "#stores/modeler"
import { useStore } from "#stores/workspace"
import { getCommands } from "./commands"

const schema = (name: string) => workbookToJsonSchemaText({ name, sheets: [] })
const files = new Map<string, string>()
const platform = {
  listFiles: async () => [...files.keys()],
  readFile: async (name: string) => files.get(name)!,
  writeFile: async (name: string, text: string) => void files.set(name, text),
  renameFile: async (from: string, to: string) => {
    if (files.has(to)) return false
    files.set(to, files.get(from)!)
    return files.delete(from)
  },
  deleteFile: async (name: string) => void files.delete(name),
} as unknown as Platform
const run = (id: string) => getCommands().find((c) => c.id === id)!.run()

describe("a workbook with a schema of the same name", () => {
  beforeEach(async () => {
    vi.stubGlobal("window", { confirm: () => true })
    files.clear()
    files.set("w.data.json", JSON.stringify({ "@entity": "workbook", name: "w", sheets: [] }))
    files.set("w.schema.json", schema("w"))
    files.set("other.schema.json", schema("other"))
    useStore.setState({ platform, docs: {}, toasts: [], prompt: null, active: null })
    useModeler.setState({ active: true, schema: null, sel: null, dataFile: null })
    await useModeler.getState().refresh()
    await useModeler.getState().openData("w.data.json")
  })
  afterEach(() => vi.unstubAllGlobals())

  it("is deleted without the schema", async () => {
    await run("file.delete")
    await vi.waitFor(() => expect(files.has("w.data.json")).toBe(false))
    expect([...files.keys()].sort()).toEqual(["other.schema.json", "w.schema.json"])
  })

  it("is renamed without a schema being moved or replaced", async () => {
    void run("file.rename")
    useStore.getState().prompt!.onSubmit("other")
    await vi.waitFor(() => expect(files.has("w.data.json")).toBe(false))
    expect([...files.keys()].sort()).toEqual(["other.data.json", "other.schema.json", "w.schema.json"])
    expect(files.get("other.schema.json")).toBe(schema("other"))
  })
})
