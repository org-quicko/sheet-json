/**
 * The workbench state: which schema is open in the Schema view and which workbook in the Data view. Schemas and workbooks are
 * independent files. The only thing that crosses from one to the other is a one-time copy: an empty workbook made from a schema.
 */
import { create } from "zustand"
import { applyOp, createEmptyData, toDataFileName, toSchemaFileName, jsonSchemaToWorkbook, opError, parseWorkbookDataText, workbookToJsonSchemaText, type ModelOp, type WorkbookDef } from "@sheet-tools/core"
import { useStore } from "#stores/workspace"
import { fileKind, stripExt, DATA_EXT, SCHEMA_EXT } from "#lib/utils"

export interface Schema {
  file: string
  def: WorkbookDef
  /** Text last read from or written to disk. */
  saved: string
  dirty: boolean
}

export type View = "schema" | "data"

interface State {
  /** Whether the app shows this workbench instead of the older file editor. */
  active: boolean
  /** Schema files in the workspace. */
  schemas: string[]
  /** The schema open in the Schema view. */
  schema: Schema | null
  /** The selected block of the open schema. */
  sel: { sheet: string; block: string } | null
  /** The workbook open in the Data view. */
  dataFile: string | null
  view: View
  /** The first level of the side nav: which list the Explorer shows, and whether it is open. */
  nav: View
  navOpen: boolean
  /** Click on a rail icon: show that list, or hide the Explorer when it is already showing. */
  showNav(nav: View): void

  setActive(on: boolean): void
  refresh(): Promise<void>
  openSchema(file: string, sheet?: string, block?: string): Promise<void>
  openData(file: string, sheet?: number, block?: number): Promise<void>
  newSchema(name: string): Promise<void>
  /** Pick a .json file from disk, work out whether it is a schema or a workbook, copy it into the workspace and open it. */
  importFile(expect?: "schema" | "workbook"): Promise<void>
  /** A new schema that describes a workbook. A copy: the two are not linked afterwards. */
  /** A new, empty workbook with the structure of a schema. A copy: the two are not linked afterwards. */
  dataFromSchema(schemaFile: string): Promise<void>
  select(sheet: string, block: string): void
  /** Applies a change to the open schema. Returns an error message or null. */
  edit(op: ModelOp): string | null
  rename(file: string, name: string): Promise<void>
  duplicate(file: string): Promise<void>
  remove(file: string): Promise<void>
  /** Saves the open schema and every unsaved workbook. */
  saveAll(quiet?: boolean): Promise<void>
}

// The old file editor is only reachable with this flag (used by the drag-and-drop e2e).
const KEY = "sheet-tools:legacy-editor"
const toast = (m: string, tone: "info" | "error" = "info") => useStore.getState().toast(m, tone)
const platform = () => useStore.getState().platform
const serialize = (def: WorkbookDef) => workbookToJsonSchemaText(def) + "\n"
const clean = (name: string) => name.trim().replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^\.+/, "")
const stem = (file: string) => stripExt(stripExt(file))

/** `base` + ext, or base_2, base_3… when taken. */
function freeName(base: string, ext: string): string {
  const taken = useStore.getState().files
  let name = base + ext
  for (let i = 2; taken.includes(name); i++) name = `${base}_${i}${ext}`
  return name
}

export const useModeler = create<State>((set, get) => ({
  active: (() => {
    try {
      return localStorage.getItem(KEY) !== "on"
    } catch {
      return true
    }
  })(),
  schemas: [],
  schema: null,
  sel: null,
  dataFile: null,
  view: "schema",
  nav: "schema",
  navOpen: true,
  showNav(nav) {
    set((s) => (s.nav === nav && s.navOpen ? { navOpen: false } : { nav, navOpen: true }))
  },

  setActive(on) {
    set({ active: on })
    try {
      localStorage.setItem(KEY, on ? "off" : "on")
    } catch {
      /* not remembered */
    }
    if (on) void get().refresh()
  },

  async refresh() {
    if (!platform()) return
    await useStore.getState().refreshFiles()
    const files = useStore.getState().files
    const schemas = files.filter((f) => fileKind(f) === "schema")
    set({ schemas, dataFile: get().dataFile && files.includes(get().dataFile!) ? get().dataFile : null })
    const { schema } = get()
    if (schema && !schemas.includes(schema.file)) set({ schema: null, sel: null })
    if (!get().schema && schemas[0]) await get().openSchema(schemas[0])
  },

  async openSchema(file, sheet, block) {
    if (get().schema?.file !== file) {
      if (get().schema?.dirty) await get().saveAll()
      try {
        const text = await platform()!.readFile(file)
        const def = jsonSchemaToWorkbook(JSON.parse(text))
        const first = def.sheets.find((s) => s.blocks.length)
        set({ schema: { file, def, saved: text, dirty: false }, sel: first ? { sheet: first.name, block: first.blocks[0]!.name } : null })
      } catch (e) {
        return toast(`Could not open ${file}: ${(e as Error).message}`, "error")
      }
    }
    if (sheet && block) set({ sel: { sheet, block } })
    set({ view: "schema", nav: "schema" })
  },

  async openData(file, sheet, block) {
    await useStore.getState().loadStandalone(file)
    if (!useStore.getState().docs[file]?.data) return
    set({ dataFile: file, view: "data", nav: "data" })
    if (sheet !== undefined && block !== undefined) useStore.getState().setSel(file, { sheet, block, r: 0, c: 0 })
  },

  async newSchema(name) {
    const base = clean(name)
    if (!base) return
    const file = base + SCHEMA_EXT
    if (useStore.getState().files.includes(file)) return toast(`${file} already exists`, "error")
    await platform()!.writeFile(file, serialize({ name: base, sheets: [{ name: "sheet_1", blocks: [] }] }))
    await get().refresh()
    await get().openSchema(file)
  },

  async importFile(expect) {
    const p = platform()!
    const picked = await p.openFileDialog()
    if (!picked) return
    if (!/\.json$/i.test(picked.name)) return toast(`${picked.name} is not a .json file. Only .json files can be opened.`, "error")
    // TODO: validate against the sheet-json core schema. For now the file must parse as JSON and be readable as a schema or workbook.
    let kind: "schema" | "workbook"
    try {
      const json = JSON.parse(picked.text)
      // A file named .schema.json or .data.json says what it is; otherwise a JSON Schema has "$schema" or "properties".
      const looksLikeSchema = picked.name.endsWith(SCHEMA_EXT) || (!picked.name.endsWith(DATA_EXT) && json !== null && typeof json === "object" && ("$schema" in json || "properties" in json))
      kind = looksLikeSchema ? "schema" : "workbook"
      if (expect && kind !== expect) return toast(`${picked.name} looks like a ${kind}, not a ${expect}.`, "error")
      if (kind === "schema") jsonSchemaToWorkbook(json)
      else parseWorkbookDataText(picked.text)
    } catch (e) {
      return toast(`Could not read ${picked.name}: ${(e as Error).message}`, "error")
    }
    const file = kind === "schema" ? toSchemaFileName(picked.name) : toDataFileName(picked.name)
    if (useStore.getState().files.includes(file) && !window.confirm(`${file} already exists in this workspace. Overwrite it?`)) return
    await p.writeFile(file, picked.text)
    await get().refresh()
    if (kind === "schema") await get().openSchema(file)
    else await get().openData(file, 0, 0)
  },

  async dataFromSchema(schemaFile) {
    try {
      // the open schema may have changes that are not saved yet: the copy follows what is on screen
      const open = get().schema
      const def = open?.file === schemaFile ? open.def : jsonSchemaToWorkbook(JSON.parse(await platform()!.readFile(schemaFile)))
      const file = freeName(stem(schemaFile), DATA_EXT)
      await platform()!.writeFile(file, JSON.stringify(createEmptyData(def), null, 2) + "\n")
      await get().refresh()
      await get().openData(file)
      toast(`Created empty workbook ${file}`)
    } catch (e) {
      toast(`Could not create a workbook: ${(e as Error).message}`, "error")
    }
  },

  select(sheet, block) {
    set({ sel: { sheet, block } })
  },

  edit(op) {
    const { schema } = get()
    if (!schema) return "Open a schema first."
    const error = opError(schema.def, op)
    if (error) return error
    const { def } = applyOp(schema.def, [], op)
    // a rename carries the selection along
    let sel = get().sel
    if (sel && op.t === "renameSheet" && sel.sheet === op.sheet) sel = { ...sel, sheet: op.to }
    if (sel && op.t === "renameBlock" && sel.sheet === op.sheet && sel.block === op.block) sel = { ...sel, block: op.to }
    if (sel && ((op.t === "removeSheet" && sel.sheet === op.sheet) || (op.t === "removeBlock" && sel.sheet === op.sheet && sel.block === op.block))) sel = null
    set({ schema: { ...schema, def, dirty: true }, sel })
    return null
  },

  async rename(file, rawName) {
    const base = clean(stem(rawName))
    const ext = fileKind(file) === "schema" ? SCHEMA_EXT : DATA_EXT
    const name = base + ext
    if (!base || name === file) return
    if (useStore.getState().files.includes(name)) return toast(`${name} already exists`, "error")
    const p = platform()!
    await get().saveAll()
    await p.writeFile(name, await p.readFile(file))
    await p.deleteFile(file)
    useStore.getState().closeTab(file)
    useStore.setState((s) => {
      const docs = { ...s.docs }
      delete docs[file]
      return { docs }
    })
    set((s) => ({ schema: s.schema?.file === file ? null : s.schema, dataFile: s.dataFile === file ? null : s.dataFile }))
    await get().refresh()
    if (ext === SCHEMA_EXT) await get().openSchema(name)
    else await get().openData(name)
  },

  async duplicate(file) {
    const p = platform()!
    const ext = fileKind(file) === "schema" ? SCHEMA_EXT : DATA_EXT
    await get().saveAll()
    await p.writeFile(freeName(`${stem(file)}_copy`, ext), await p.readFile(file))
    await get().refresh()
  },

  async remove(file) {
    if (!window.confirm(`Delete ${file} from this workspace? This cannot be undone.`)) return
    await platform()!.deleteFile(file)
    useStore.setState((s) => {
      const docs = { ...s.docs }
      delete docs[file]
      return { docs }
    })
    set((s) => ({ schema: s.schema?.file === file ? null : s.schema, sel: s.schema?.file === file ? null : s.sel, dataFile: s.dataFile === file ? null : s.dataFile }))
    await get().refresh()
  },

  async saveAll(quiet = false) {
    const { schema } = get()
    const p = platform()
    if (!p) return
    try {
      if (schema?.dirty) {
        const text = serialize(schema.def)
        await p.writeFile(schema.file, text)
        set({ schema: { ...schema, saved: text, dirty: false } })
      }
      const { docs } = useStore.getState()
      for (const f of Object.keys(docs)) if (docs[f]!.standalone && docs[f]!.dirty) await useStore.getState().save(f)
      await get().refresh()
      if (!quiet) toast("Saved")
    } catch (e) {
      toast(`Save failed: ${(e as Error).message}`, "error")
    }
  },
}))
