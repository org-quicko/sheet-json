import { beforeEach, describe, expect, it, vi } from "vitest"
import { workbookToJsonSchemaText } from "@sheet-tools/core"
import type { Platform } from "#lib/platform"
import { validateDoc } from "#lib/workbook"
import { useStore } from "./workspace"
import { useModeler } from "./modeler"

const schemaText = workbookToJsonSchemaText({ name: "w", sheets: [{ name: "s", blocks: [{ kind: "table", name: "t", columns: [{ name: "age", type: "integer" }] }] }] }) + "\n"
const dataText = JSON.stringify({ "@entity": "workbook", name: "w", sheets: [{ "@entity": "sheet", name: "s", blocks: [{ "@entity": "table", name: "t", header: ["age"], rows: [["old"]] }] }] })

/** The workspace, in memory. The same two files can be downloaded, as the app does for a link. */
const files = new Map<string, string>()
const platform = {
  listFiles: async () => [...files.keys()],
  readFile: async (name: string) => files.get(name)!,
  writeFile: async (name: string, text: string) => void files.set(name, text),
  deleteFile: async (name: string) => void files.delete(name),
  fetchText: async (url: string) => (url.endsWith(".schema.json") ? schemaText : dataText),
} as unknown as Platform

const modeler = () => useModeler.getState()
const problems = (file: string) => validateDoc(useStore.getState().docs[file]!).map((i) => i.message)

beforeEach(async () => {
  files.clear()
  useStore.setState({ platform, docs: {}, toasts: [], prompt: null, active: null })
  useModeler.setState({ schema: null, sel: null, dataFile: null })
  await modeler().openLinks({ schema: "https://x.test/a.schema.json", data: "https://x.test/w.data.json" })
})

describe("Save as of a checked workbook", () => {
  it("keeps the check as it is when the name is confirmed", async () => {
    await modeler().saveAs()
    modeler().edit({ t: "renameSheet", sheet: "s", to: "s2" }) // the check changes while the name is asked for
    useStore.getState().prompt!.onSubmit("copy")
    await vi.waitFor(() => expect(modeler().dataFile).toBe("copy.data.json"))
    await vi.waitFor(() => expect(problems("copy.data.json")).toEqual(["Not defined in the schema"]))
  })
})
