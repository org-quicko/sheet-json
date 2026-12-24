/**
 * The workbench state: which schema is open in the Schema view and which workbook in the Data view. Schemas and workbooks are
 * independent files. The only thing that crosses from one to the other is a one-time copy: an empty workbook made from a schema.
 */
import { create } from "zustand"
import { applyOp, createEmptyData, toDataFileName, toSchemaFileName, jsonSchemaToWorkbook, opError, parseWorkbookDataText, workbookToJsonSchemaText, type ModelOp, type WorkbookDef } from "@sheet-tools/core"
import { docTitle, useStore, type Doc } from "#stores/workspace"
import { fileKind, stripExt, DATA_EXT, SCHEMA_EXT } from "#lib/utils"

export interface Schema {
  file: string
  def: WorkbookDef
  /** Text last read from or written to the workspace. */
  saved: string
  dirty: boolean
}

export type View = "schema" | "data"
export type Kind = "schema" | "workbook"
/** Addresses of files to import and open when the app starts. */
export interface Links {
  schema?: string
  data?: string
}
/** Where a schema goes: into the Schemas part, or to the check of a workbook (null: no workbook is open). */
export type SchemaTarget = "schemas" | { check: string | null }
interface ImportOptions {
  expect?: Kind
  /** Where the content goes when it is a schema. Fixed when the import starts. Workbooks always go into the workspace. */
  to?: SchemaTarget
  /** When a different file with that name is in the workspace, a "no" to the overwrite opens the file that is there. */
  openKept?: boolean
}

interface State {
  /** Whether the app shows this workbench instead of the older file editor. */
  active: boolean
  /** Schema files in the workspace. */
  schemas: string[]
  /** Workbook files in the workspace. */
  workbooks: string[]
  /** The schema open in the Schema view. */
  schema: Schema | null
  /** The selected block of the open schema. */
  /** What is selected in the open schema: a block, a sheet (block is null) or, when null, the schema file itself. */
  sel: { sheet: string; block: string | null } | null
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
  /** The files changed under the app (MCP): bring the lists and the open schema up to date, and open nothing. */
  syncWorkspace(): Promise<void>
  openSchema(file: string, sheet?: string, block?: string): Promise<void>
  openData(file: string, sheet?: number, block?: number): Promise<void>
  newSchema(name: string): Promise<void>
  /** The Import dialog: open (with the kind it expects, if any, and where a schema goes) or closed. */
  importing: { expect?: Kind; to: SchemaTarget } | null
  /** `check`: import a schema to check the open workbook against. */
  showImport(expect?: Kind, check?: boolean): void
  hideImport(): void
  /** Stop checking the open workbook. */
  stopCheck(): void
  /**
   * Work out whether `text` is a schema or a workbook and check that it can be read. A workbook, or a schema for the Schemas
   * part, is copied into the workspace and opened; a schema for a check is only kept in memory, on its workbook. `name` is a
   * file name or the last part of a URL; when it is empty, the name comes from the content. Returns false when nothing was
   * imported (the reason is shown as a toast). It asks before it overwrites a different file of the same name.
   */
  importText(name: string, text: string, options?: ImportOptions): Promise<boolean>
  /** Pick a .json file from disk and import it. */
  importFile(options?: ImportOptions): Promise<boolean>
  /** Download a schema or workbook from an http(s) address and import it. */
  importUrl(url: string, options?: ImportOptions): Promise<boolean>
  /** Import and open the files the app was started with. With both, the workbook is on screen, checked against the schema, which is not kept. */
  openLinks(links: Links): Promise<void>
  /** Save a copy of a schema outside the workspace. The open schema is exported as shown, with its unsaved changes. */
  exportSchema(file?: string): Promise<void>
  /** Save the open schema or workbook under a new name, and carry on with that file. */
  saveAs(): Promise<void>
  /** Throw away unsaved changes to the open file and read the saved copy again. */
  revert(): Promise<void>
  /** Close the open schema or workbook (the file stays in the Explorer). */
  closeEditor(): void
  /** A new schema that describes a workbook. A copy: the two are not linked afterwards. */
  /** A new, empty workbook with the structure of a schema. A copy: the two are not linked afterwards. */
  dataFromSchema(schemaFile: string): Promise<void>
  select(sheet: string, block: string): void
  /** Select a sheet of the open schema (no block), or the schema file itself when `sheet` is null. */
  selectSheet(sheet: string | null): void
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
/** Set once the person has closed the open schema, so the Explorer does not open another by itself. */
let noAutoOpen = false
/** Sets or ends (`by` unset) the check of an open workbook. */
const setCheckedBy = (file: string, by: Doc["checkedBy"]) =>
  useStore.setState((s) => (s.docs[file] ? { docs: { ...s.docs, [file]: { ...s.docs[file]!, checkedBy: by } } } : s))
const stem = (file: string) => stripExt(stripExt(docTitle(file)))
/** Asks for a file name, writes `text` to the workspace under it with `ext`, then calls `done` with the name. */
function saveToWorkspace(suggested: string, ext: string, text: string, done: (name: string) => Promise<void>) {
  useStore.getState().askPrompt({
    title: "Save as",
    label: "File name",
    initial: stem(suggested),
    confirmLabel: "Save",
    onSubmit: async (v) => {
      const base = clean(stripExt(stripExt(v)))
      if (!base) return
      const name = base + ext
      if (useStore.getState().files.includes(name) && !window.confirm(`${name} already exists. Overwrite it?`)) return
      try {
        await platform()!.writeFile(name, text)
        await done(name)
      } catch (e) {
        toast(`Save failed: ${(e as Error).message}`, "error")
      }
    },
  })
}

/** `base` + ext, or base_2, base_3… when taken. */
function freeName(base: string, ext: string): string {
  const taken = useStore.getState().files
  let name = base + ext
  for (let i = 2; taken.includes(name); i++) name = `${base}_${i}${ext}`
  return name
}

/** The open workbook, also while a schema is on screen: the one thing that a schema can check. */
export function openWorkbook(): Doc | undefined {
  const { active, dataFile } = useModeler.getState()
  const doc = active && dataFile ? useStore.getState().docs[dataFile] : undefined
  return doc?.data ? doc : undefined
}

/** Schemas-part buttons expect a schema; an import with no expected kind follows the part that is selected in the rail. */
function schemaTarget(expect?: Kind, check?: boolean): SchemaTarget {
  const { nav, dataFile } = useModeler.getState()
  return check || (!expect && nav === "data") ? { check: dataFile } : "schemas"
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
  workbooks: [],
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
    const workbooks = files.filter((f) => fileKind(f) === "data")
    set({ schemas, workbooks, dataFile: get().dataFile && workbooks.includes(get().dataFile!) ? get().dataFile : null })
    const { schema } = get()
    if (schema && !schemas.includes(schema.file)) set({ schema: null, sel: null })
    if (!get().schema && schemas[0] && !noAutoOpen) await get().openSchema(schemas[0])
  },

  async syncWorkspace() {
    await useStore.getState().refreshFiles()
    const files = useStore.getState().files
    const schemas = files.filter((f) => fileKind(f) === "schema")
    set({ schemas, workbooks: files.filter((f) => fileKind(f) === "data") })
    const file = get().schema?.file
    if (!file || !schemas.includes(file)) return
    try {
      const text = await platform()!.readFile(file)
      const { schema, sel } = get() // as they are after the read: unsaved changes stay on screen
      if (schema?.file !== file || schema.dirty || text === schema.saved) return
      const def = jsonSchemaToWorkbook(JSON.parse(text))
      const sheet = def.sheets.find((s) => s.name === sel?.sheet)
      const kept = sel && sheet && (sel.block === null || sheet.blocks.some((b) => b.name === sel.block))
      set({ schema: { file, def, saved: text, dirty: false }, sel: kept ? sel : null })
    } catch (e) {
      toast(`Could not read ${file}: ${(e as Error).message}`, "error")
    }
  },

  async openSchema(file, sheet, block) {
    noAutoOpen = false
    if (get().schema?.file !== file) {
      if (get().schema?.dirty) await get().saveAll()
      try {
        const text = await platform()!.readFile(file)
        const def = jsonSchemaToWorkbook(JSON.parse(text))
        const first = def.sheets.find((s) => s.blocks.length) ?? def.sheets[0]
        set({ schema: { file, def, saved: text, dirty: false }, sel: first ? { sheet: first.name, block: first.blocks[0]?.name ?? null } : null })
      } catch (e) {
        return toast(`Could not open ${file}: ${(e as Error).message}`, "error")
      }
    }
    if (sheet && block) set({ sel: { sheet, block } })
    set({ view: "schema", nav: "schema" })
    useStore.setState({ active: null }) // the Edit menu then has nothing to act on
  },

  async openData(file, sheet, block) {
    await useStore.getState().loadStandalone(file)
    if (!useStore.getState().docs[file]?.data) return
    set({ dataFile: file, view: "data", nav: "data" })
    useStore.setState({ active: file }) // so the Edit menu and shortcuts act on this workbook
    if (sheet !== undefined && block !== undefined) useStore.getState().setSel(file, { sheet, block, r: 0, c: 0 })
  },

  async newSchema(name) {
    const base = clean(name)
    if (!base) return
    const text = serialize({ name: base, sheets: [{ name: "sheet_1", blocks: [] }] })
    const p = platform()!
    const file = base + SCHEMA_EXT
    if (useStore.getState().files.includes(file)) return toast(`${file} already exists`, "error")
    await p.writeFile(file, text)
    await get().refresh()
    await get().openSchema(file)
  },

  importing: null,
  showImport: (expect, check) => set({ importing: { expect, to: schemaTarget(expect, check) } }),
  hideImport: () => set({ importing: null }),

  stopCheck() {
    const { dataFile } = get()
    if (dataFile) setCheckedBy(dataFile, undefined)
  },

  async importText(name, text, { expect, to = schemaTarget(expect), openKept = false } = {}) {
    const p = platform()!
    const label = name || "the pasted text"
    // TODO: validate against the sheet-json core schema. For now the text must parse as JSON and be readable as a schema or workbook.
    let kind: Kind
    let contentName: string
    let def: WorkbookDef | undefined
    try {
      const json = JSON.parse(text)
      // A name that ends in .schema.json or .data.json says what it is; otherwise a JSON Schema has "$schema" or "properties".
      const looksLikeSchema = name.endsWith(SCHEMA_EXT) || (!name.endsWith(DATA_EXT) && json !== null && typeof json === "object" && ("$schema" in json || "properties" in json))
      kind = looksLikeSchema ? "schema" : "workbook"
      if (expect && kind !== expect) return (toast(`${label} looks like a ${kind}, not a ${expect}.`, "error"), false)
      if (kind === "schema") def = jsonSchemaToWorkbook(json)
      contentName = def ? def.name : parseWorkbookDataText(text).name
    } catch (e) {
      return (toast(`Could not read ${label}: ${(e as Error).message}`, "error"), false)
    }
    // The copy goes into the workspace under the name its kind asks for.
    const base = clean(stem(name)) || clean(contentName) || "imported"
    const key = (kind === "schema" ? toSchemaFileName : toDataFileName)(base)
    if (def && to !== "schemas") {
      if (!to.check) return (toast("Open a workbook first, then import the schema to check it.", "error"), false)
      // a download takes time: the workbook can be closed or renamed before the schema arrives
      if (!useStore.getState().docs[to.check]) return (toast(`${docTitle(to.check)} is no longer open. Nothing was checked.`, "error"), false)
      setCheckedBy(to.check, { name: key, def })
      // the person may have asked from another part: show what was checked, unless they went to another workbook
      if (get().dataFile === to.check) await get().openData(to.check)
      return true
    }
    const exists = useStore.getState().files.includes(key)
    const same = exists && (await p.readFile(key)) === text
    const write = !same && (!exists || window.confirm(`${key} already exists in the workspace. Overwrite it?${openKept ? " Cancel opens the copy you have." : ""}`))
    if (!same && !write && !openKept) return false
    const checkedBy = useStore.getState().docs[key]?.checkedBy
    if (write) {
      await p.writeFile(key, text)
      // An open copy shows the old content, so it is read again.
      if (get().schema?.file === key) set({ schema: null, sel: null })
      useStore.setState((s) => ({ docs: Object.fromEntries(Object.entries(s.docs).filter(([k]) => k !== key)) }))
    }
    await get().refresh()
    if (kind === "schema") await get().openSchema(key)
    else {
      await get().openData(key, 0, 0)
      setCheckedBy(key, checkedBy)
    }
    if (write) toast(`Imported ${key}`)
    return true
  },

  async importFile({ expect, to = schemaTarget(expect) } = {}) {
    const picked = await platform()!.openFileDialog()
    if (!picked) return false
    if (!/\.json$/i.test(picked.name)) return (toast(`${picked.name} is not a .json file. Only .json files can be opened.`, "error"), false)
    return get().importText(picked.name, picked.text, { expect, to })
  },

  async importUrl(url, { expect, to = schemaTarget(expect), openKept } = {}) {
    let address: URL
    try {
      address = new URL(url.trim())
    } catch {
      return (toast("Enter a full address that starts with https:// or http://", "error"), false)
    }
    if (address.protocol !== "https:" && address.protocol !== "http:") return (toast("Only http and https addresses can be imported.", "error"), false)
    let text: string
    try {
      text = await platform()!.fetchText(address.href)
    } catch (e) {
      return (toast(`Could not download ${address.href}: ${(e as Error).message}`, "error"), false)
    }
    let name = address.pathname.split("/").pop() ?? ""
    try {
      name = decodeURIComponent(name)
    } catch {
      /* a stray % in the address: keep the name as it is */
    }
    return get().importText(name, text, { expect, to, openKept })
  },

  async openLinks({ schema, data }) {
    try {
      if (!data) return void (schema && (await get().importUrl(schema, { expect: "schema", openKept: true })))
      if (!(await get().importUrl(data, { expect: "workbook", openKept: true }))) return
      if (schema) await get().importUrl(schema, { expect: "schema", to: { check: get().dataFile } })
    } catch (e) {
      toast(`Could not open the linked file: ${(e as Error).message}`, "error")
    }
  },

  async exportSchema(file) {
    const p = platform()!
    const open = get().schema
    const target = file ?? open?.file
    if (!target) return
    try {
      const text = open?.file === target ? serialize(open.def) : await p.readFile(target)
      const name = await p.exportFile(docTitle(target), text)
      if (name) toast(`Exported ${name}`)
    } catch (e) {
      toast(`Could not export ${docTitle(target)}: ${(e as Error).message}`, "error")
    }
  },

  async saveAs() {
    const { view, schema, dataFile } = get()
    if (view === "schema" && schema) {
      saveToWorkspace(schema.file, SCHEMA_EXT, serialize(schema.def), async (name) => {
        set({ schema: null, sel: null })
        await get().refresh()
        await get().openSchema(name)
      })
    } else if (view === "data" && dataFile) {
      const doc = useStore.getState().docs[dataFile]
      if (!doc?.data) return
      saveToWorkspace(dataFile, DATA_EXT, JSON.stringify(doc.data, null, 2) + "\n", async (name) => {
        // read now: a schema that is still downloading can arrive while the name is asked for
        const checkedBy = useStore.getState().docs[dataFile]?.checkedBy
        useStore.setState((s) => ({ docs: Object.fromEntries(Object.entries(s.docs).filter(([k]) => k !== dataFile)) }))
        await get().refresh()
        await get().openData(name, 0, 0)
        setCheckedBy(name, checkedBy)
      })
    }
  },

  async revert() {
    const { view, schema, dataFile } = get()
    if (view === "schema" && schema) {
      if (schema.dirty && !window.confirm(`Discard your changes to ${docTitle(schema.file)} and reload the saved copy?`)) return
      const { file } = schema
      set({ schema: null, sel: null })
      await get().openSchema(file)
    } else if (view === "data" && dataFile) {
      const doc = useStore.getState().docs[dataFile]
      if (doc?.dirty && !window.confirm(`Discard your changes to ${docTitle(dataFile)} and reload the saved copy?`)) return
      useStore.setState((s) => ({ docs: Object.fromEntries(Object.entries(s.docs).filter(([k]) => k !== dataFile)) }))
      await get().openData(dataFile, 0, 0)
      setCheckedBy(dataFile, doc?.checkedBy)
    }
  },

  closeEditor() {
    const { view, schema, dataFile } = get()
    if (view === "schema" && schema) {
      if (schema.dirty && !window.confirm(`Close ${docTitle(schema.file)} and discard its unsaved changes?`)) return
      noAutoOpen = true
      set({ schema: null, sel: null })
    } else if (view === "data" && dataFile) {
      const doc = useStore.getState().docs[dataFile]
      if (doc?.dirty && !window.confirm(`Close ${docTitle(dataFile)} and discard its unsaved changes?`)) return
      useStore.setState((s) => ({ docs: Object.fromEntries(Object.entries(s.docs).filter(([k]) => k !== dataFile)), active: null }))
      set({ dataFile: null })
    }
  },

  async dataFromSchema(schemaFile) {
    try {
      // the open schema may have changes that are not saved yet: the copy follows what is on screen
      const open = get().schema
      const def = open?.file === schemaFile ? open.def : jsonSchemaToWorkbook(JSON.parse(await platform()!.readFile(schemaFile)))
      const text = JSON.stringify(createEmptyData(def), null, 2) + "\n"
      const p = platform()!
      const file = freeName(stem(schemaFile), DATA_EXT)
      await p.writeFile(file, text)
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

  selectSheet(sheet) {
    set({ sel: sheet === null ? null : { sheet, block: null }, view: "schema", nav: "schema" })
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
    if (sel && ((op.t === "removeSheet" && sel.sheet === op.sheet) || (op.t === "removeBlock" && sel.sheet === op.sheet && sel.block === op.block))) sel = op.t === "removeBlock" ? { sheet: op.sheet, block: null } : null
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
    const checkedBy = useStore.getState().docs[file]?.checkedBy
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
    else {
      await get().openData(name)
      setCheckedBy(name, checkedBy)
    }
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
