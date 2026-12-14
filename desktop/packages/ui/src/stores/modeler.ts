/**
 * The workbench state: which schema is open in the Schema view and which workbook in the Data view. Schemas and workbooks are
 * independent files. The only thing that crosses from one to the other is a one-time copy: an empty workbook made from a schema.
 */
import { create } from "zustand"
import { applyOp, createEmptyData, toDataFileName, toSchemaFileName, jsonSchemaToWorkbook, opError, parseWorkbookDataText, workbookToJsonSchemaText, type ModelOp, type WorkbookDef } from "@sheet-tools/core"
import { docTitle, useStore } from "#stores/workspace"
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
  /** Schema files: those opened from disk, then the workspace ones. */
  schemas: string[]
  /** Workbook files: those opened from disk, then the workspace ones. */
  workbooks: string[]
  /** Files opened from anywhere on disk. They are read and written in place, never copied into the workspace. */
  openedSchemas: string[]
  openedWorkbooks: string[]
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
  openSchema(file: string, sheet?: string, block?: string): Promise<void>
  openData(file: string, sheet?: number, block?: number): Promise<void>
  newSchema(name: string): Promise<void>
  /**
   * Pick .json files from disk, work out whether each is a schema or a workbook, and open it where it is: Save writes back to the
   * same file. Where the platform cannot keep a handle to the file (Firefox, Safari) it is copied into browser storage instead.
   */
  importFile(expect?: "schema" | "workbook"): Promise<void>
  /** Stop listing a file that was opened from disk. The file itself is untouched. */
  closeOpened(file: string): void
  /** Save the open schema or workbook under a new name and location, and carry on with that file. */
  saveAs(): Promise<void>
  /** Throw away unsaved changes to the open file and read it from disk again. */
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
const stem = (file: string) => stripExt(stripExt(docTitle(file)))
/** Browsers that can open and save files in place (Chromium): files live on disk, so browser storage is not used. */
const webFileSystem = () => platform()?.kind === "web" && !!platform()?.openFromDisk

/** Browsers without in-place file access: a .json file is picked, and a copy goes into the workspace (browser storage) under the right name. */
async function openCopy(p: NonNullable<ReturnType<typeof platform>>): Promise<{ key: string; text: string }[] | null> {
  const picked = await p.openFileDialog()
  if (!picked) return null
  if (!/\.json$/i.test(picked.name)) return [{ key: picked.name, text: picked.text }]
  const looksLikeSchema = picked.name.endsWith(SCHEMA_EXT)
  const key = looksLikeSchema ? toSchemaFileName(picked.name) : picked.name.endsWith(DATA_EXT) ? picked.name : toDataFileName(picked.name)
  if (useStore.getState().files.includes(key) && !window.confirm(`${key} already exists in browser storage. Overwrite it?`)) return null
  await p.writeFile(key, picked.text)
  return [{ key, text: picked.text }]
}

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
  workbooks: [],
  openedSchemas: [],
  openedWorkbooks: [],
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
    // Where the workspace is only browser storage and the browser can open files in place, the workspace is not shown at all.
    const hideWorkspace = webFileSystem()
    const files = hideWorkspace ? [] : useStore.getState().files
    const { openedSchemas, openedWorkbooks } = get()
    const unique = (l: string[]) => [...new Set(l)]
    const schemas = unique([...openedSchemas, ...files.filter((f) => fileKind(f) === "schema")])
    const workbooks = unique([...openedWorkbooks, ...files.filter((f) => fileKind(f) === "data")])
    set({ schemas, workbooks, dataFile: get().dataFile && workbooks.includes(get().dataFile!) ? get().dataFile : null })
    const { schema } = get()
    if (schema && !schemas.includes(schema.file)) set({ schema: null, sel: null })
    if (!get().schema && schemas[0] && !noAutoOpen) await get().openSchema(schemas[0])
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
    if (webFileSystem() && p.saveAs) {
      // choose where it goes on disk
      const saved = await p.saveAs(base + SCHEMA_EXT, text)
      if (!saved) return
      set((s) => ({ openedSchemas: [...s.openedSchemas, saved.key] }))
      await get().refresh()
      return get().openSchema(saved.key)
    }
    const file = base + SCHEMA_EXT
    if (useStore.getState().files.includes(file)) return toast(`${file} already exists`, "error")
    await p.writeFile(file, text)
    await get().refresh()
    await get().openSchema(file)
  },

  async importFile(expect) {
    const p = platform()!
    const picked = p.openFromDisk ? await p.openFromDisk() : await openCopy(p)
    if (!picked?.length) return
    let last: { key: string; kind: "schema" | "workbook" } | null = null
    for (const { key, text } of picked) {
      const name = docTitle(key)
      if (!/\.json$/i.test(name)) {
        toast(`${name} is not a .json file. Only .json files can be opened.`, "error")
        continue
      }
      // TODO: validate against the sheet-json core schema. For now the file must parse as JSON and be readable as a schema or workbook.
      let kind: "schema" | "workbook"
      try {
        const json = JSON.parse(text)
        // A file named .schema.json or .data.json says what it is; otherwise a JSON Schema has "$schema" or "properties".
        const looksLikeSchema = name.endsWith(SCHEMA_EXT) || (!name.endsWith(DATA_EXT) && json !== null && typeof json === "object" && ("$schema" in json || "properties" in json))
        kind = looksLikeSchema ? "schema" : "workbook"
        if (expect && kind !== expect) {
          toast(`${name} looks like a ${kind}, not a ${expect}.`, "error")
          continue
        }
        if (kind === "schema") jsonSchemaToWorkbook(json)
        else parseWorkbookDataText(text)
      } catch (e) {
        toast(`Could not read ${name}: ${(e as Error).message}`, "error")
        continue
      }
      // A file inside the workspace comes back as a bare name and is already listed; anything else is opened where it is.
      if (/[\\/]/.test(key)) set((s) => (kind === "schema" ? { openedSchemas: [...new Set([...s.openedSchemas, key])] } : { openedWorkbooks: [...new Set([...s.openedWorkbooks, key])] }))
      last = { key, kind }
    }
    if (!last) return
    await get().refresh()
    if (last.kind === "schema") await get().openSchema(last.key)
    else await get().openData(last.key, 0, 0)
  },

  async saveAs() {
    const p = platform()
    const { view, schema, dataFile } = get()
    if (!p?.saveAs) return toast("Save As needs a file picker, which this browser does not have.", "error")
    const remember = (key: string, kind: "schema" | "workbook") => {
      if (!/[\\/]/.test(key)) return // a workspace file is listed already
      set((s) => (kind === "schema" ? { openedSchemas: [...new Set([...s.openedSchemas, key])] } : { openedWorkbooks: [...new Set([...s.openedWorkbooks, key])] }))
    }
    try {
      if (view === "schema" && schema) {
        const saved = await p.saveAs(docTitle(schema.file), serialize(schema.def))
        if (!saved) return
        remember(saved.key, "schema")
        set({ schema: null, sel: null })
        await get().refresh()
        await get().openSchema(saved.key)
      } else if (view === "data" && dataFile) {
        const doc = useStore.getState().docs[dataFile]
        if (!doc?.data) return
        const saved = await p.saveAs(docTitle(dataFile), JSON.stringify(doc.data, null, 2) + "\n")
        if (!saved) return
        remember(saved.key, "workbook")
        useStore.setState((s) => ({ docs: Object.fromEntries(Object.entries(s.docs).filter(([k]) => k !== dataFile)) }))
        await get().refresh()
        await get().openData(saved.key, 0, 0)
      }
    } catch (e) {
      toast(`Save failed: ${(e as Error).message}`, "error")
    }
  },

  async revert() {
    const { view, schema, dataFile } = get()
    if (view === "schema" && schema) {
      if (schema.dirty && !window.confirm(`Discard your changes to ${docTitle(schema.file)} and reload it from disk?`)) return
      const { file } = schema
      set({ schema: null, sel: null })
      await get().openSchema(file)
    } else if (view === "data" && dataFile) {
      const doc = useStore.getState().docs[dataFile]
      if (doc?.dirty && !window.confirm(`Discard your changes to ${docTitle(dataFile)} and reload it from disk?`)) return
      useStore.setState((s) => ({ docs: Object.fromEntries(Object.entries(s.docs).filter(([k]) => k !== dataFile)) }))
      await get().openData(dataFile, 0, 0)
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

  closeOpened(file) {
    set((s) => ({ openedSchemas: s.openedSchemas.filter((f) => f !== file), openedWorkbooks: s.openedWorkbooks.filter((f) => f !== file) }))
    if (get().dataFile === file) set({ dataFile: null })
    void get().refresh()
  },

  async dataFromSchema(schemaFile) {
    try {
      // the open schema may have changes that are not saved yet: the copy follows what is on screen
      const open = get().schema
      const def = open?.file === schemaFile ? open.def : jsonSchemaToWorkbook(JSON.parse(await platform()!.readFile(schemaFile)))
      const text = JSON.stringify(createEmptyData(def), null, 2) + "\n"
      const p = platform()!
      // A schema from somewhere else on disk (or no workspace folder at all) means the new workbook goes where the person says.
      if (p.saveAs && (webFileSystem() || /[\\/]/.test(schemaFile))) {
        const saved = await p.saveAs(stem(schemaFile) + DATA_EXT, text)
        if (!saved) return
        if (/[\\/]/.test(saved.key)) set((s) => ({ openedWorkbooks: [...new Set([...s.openedWorkbooks, saved.key])] }))
        await get().refresh()
        await get().openData(saved.key)
        return toast(`Created empty workbook ${docTitle(saved.key)}`)
      }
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
