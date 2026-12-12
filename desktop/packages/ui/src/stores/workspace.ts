import { create } from "zustand"
import {
  createEmptyData,
  ensureStructure,
  jsonSchemaToWorkbook,
  inferWorkbookDef,
  parseWorkbookDataText,
  reconcileDef,
  toSchemaFileName,
  workbookToJsonSchemaText,
  type BlockData,
  type WorkbookData,
  type WorkbookDef,
} from "@sheet-tools/core"
import type { Platform } from "#lib/platform"
import { baseName, extOf, fileKind, stripExt, toDataFileName, DATA_EXT } from "#lib/utils"

export interface Selection {
  sheet: number
  block: number
  field: number
  r: number
  c: number
  /** Far corner of a selected range (the active cell r,c is the anchor). Unset for a single cell. */
  fr?: number
  fc?: number
  /** "row" / "col" select whole rows / columns between the anchor and the far corner. */
  mode?: "cell" | "row" | "col"
}

/** Each step remembers the schema as it was, so undoing a data edit also undoes the schema change that came with it. */
type HistoryEntry =
  | { t: "schema"; before: WorkbookDef }
  | { t: "block"; sheet: number; block: number; before: BlockData; def: WorkbookDef }
  | { t: "data"; before: WorkbookData; def: WorkbookDef }

/** A data file and the schema it owns. The schema follows the data and is kept next to it as <name>.schema.json. */
/** The fields a block has, in order: table headers, or list keys with the number of items. */
const structureKey = (b: BlockData): string => (b["@entity"] === "table" ? b.header.join("\u0000") : b.items.map((i) => Object.keys(i)[0]).join("\u0000"))

export interface Doc {
  file: string
  /** A new file that has never been saved: Save asks where to put it. */
  untitled?: boolean
  /** An instance of a model (data modeler): the model's schema is fixed and the data is checked against it, so edits never change it. */
  bound?: boolean
  data?: WorkbookData
  def?: WorkbookDef
  error?: string
  dirty: boolean
  /** Text last read from or written to disk; lets reloads skip our own writes. */
  saved: string
  /** Text of the schema file last read or written; empty when there is none yet. */
  schemaSaved: string
  sel: Selection
  past: HistoryEntry[]
  future: HistoryEntry[]
}

export type PaletteMode = "closed" | "commands" | "goto"
export interface Toast {
  id: number
  message: string
  tone: "info" | "error"
}
export interface PromptState {
  title: string
  label: string
  initial: string
  confirmLabel: string
  onSubmit: (value: string) => void
}

interface State {
  platform: Platform | null
  location: string
  files: string[]
  docs: Record<string, Doc>
  tabs: string[]
  /** Pinned tabs sit first and are skipped by the bulk close commands. */
  pinned: string[]
  active: string | null
  palette: PaletteMode
  help: boolean
  sidebar: boolean
  /** The structure panel on the right (like VS Code's secondary side bar): outline and schema JSON. */
  structure: boolean
  problems: boolean
  theme: "dark" | "light" | "system"
  toasts: Toast[]
  prompt: PromptState | null
  /** Bumps when something asks the grid to take keyboard focus. */
  focusTick: number

  init(platform: Platform): Promise<void>
  refreshFiles(): Promise<void>
  openFile(file: string): Promise<void>
  closeTab(file: string): void
  /** Closes several tabs, asking once if any has unsaved changes. */
  closeMany(files: string[]): void
  togglePin(file: string): void
  cycleTab(dir: 1 | -1): void
  save(file?: string): Promise<void>
  saveAll(): Promise<void>
  exportActive(): Promise<void>
  /** New untitled data file: an empty workbook to add tables and lists to. */
  newData(): void
  /** Opens a new untitled data file with the tables and lists a schema describes. */
  openUntitled(file: string, def: WorkbookDef): void
  /** New untitled data file shaped by a schema file: its tables and lists, with no rows. */
  newDataFromSchema(schemaFile: string): Promise<void>
  /** Replaces the schema of a data file with one picked from disk (or from the workspace); the data gains whatever it describes. */
  importSchema(): Promise<void>
  /** Saves a copy of the data file's schema wherever the user chooses. The shared schema is never changed silently. */
  exportSchema(file: string): Promise<void>
  /** Loads a data file as an instance of a model, without opening a tab. Its schema is the model's; missing structure is added (unsaved). */
  loadBound(file: string, def: WorkbookDef): Promise<void>
  /** Open files from anywhere on disk and edit them in place. */
  openFromDisk(): Promise<void>
  /** Save to a new location chosen by the user; the tab follows the new file. */
  saveAs(file?: string): Promise<boolean>
  /** Close a tab, asking first when it has unsaved changes. */
  requestClose(file: string): void
  deleteFile(file: string): Promise<void>
  /** Renames a workspace file (the extension is kept) and keeps its tab open. Resolves false if refused. */
  renameFile(file: string, name: string): Promise<boolean>
  duplicateFile(file: string): Promise<void>
  /** Replaces one open document through `fn`, without touching its history or its unsaved mark (callers add those). */
  updateDoc(file: string, fn: (d: Doc) => Doc): void
  /** Changes the rules of the schema (type, required, enum, ...), not the data. */
  mutateSchema(file: string, fn: (def: WorkbookDef) => void): void
  /**
   * Changes one block. The schema follows: new columns and keys are added, removed ones dropped. `defFn` runs first on the schema
   * for what the data alone cannot say (a rename keeps its rules, a type change). One undo step restores both.
   */
  mutateBlock(file: string, sheet: number, block: number, fn: (b: BlockData) => void, defFn?: (def: WorkbookDef) => void): void
  /** Structural edits to a data workbook (add, rename, remove sheets and blocks). Same rules as mutateBlock. */
  mutateWorkbook(file: string, fn: (w: WorkbookData) => void, defFn?: (def: WorkbookDef) => void): void
  undo(): void
  redo(): void
  setSel(file: string, patch: Partial<Selection>): void
  setPalette(mode: PaletteMode): void
  setHelp(v: boolean): void
  toggleSidebar(): void
  setStructure(open: boolean): void
  toggleStructure(): void
  toggleProblems(): void
  setTheme(t: "dark" | "light" | "system"): void
  toast(message: string, tone?: "info" | "error"): void
  askPrompt(p: PromptState | null): void
  requestFocus(): void
  reloadClean(): Promise<void>
}

const MAX_HISTORY = 200
const emptySel = (): Selection => ({ sheet: 0, block: 0, field: 0, r: 0, c: 0 })
let toastId = 1

function applyTheme(t: "dark" | "light" | "system") {
  if (typeof document === "undefined") return
  const dark = t === "dark" || (t === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches)
  document.documentElement.classList.toggle("dark", dark)
  try {
    localStorage.setItem("sheet-tools-theme", t)
  } catch {
    /* ignore */
  }
}

function loadTheme(): "dark" | "light" | "system" {
  try {
    const v = localStorage.getItem("sheet-tools-theme")
    if (v === "dark" || v === "light" || v === "system") return v
  } catch {
    /* ignore */
  }
  return "dark"
}

/** Opens data text with the text of its schema file ("" when it has none): the schema is inferred then. */
export function parseDoc(file: string, text: string, schemaText = ""): Doc {
  const base: Doc = { file, dirty: false, saved: text, schemaSaved: schemaText, sel: emptySel(), past: [], future: [] }
  try {
    const parsed = parseWorkbookDataText(text)
    let def: WorkbookDef | undefined
    if (schemaText) {
      try {
        def = jsonSchemaToWorkbook(JSON.parse(schemaText))
      } catch {
        /* an unreadable schema file is replaced by one inferred from the data */
      }
    }
    def ??= inferWorkbookDef(parsed)
    // Data and schema agree on structure from the start: what one describes and the other lacks is added (not an edit, so not unsaved).
    base.data = ensureStructure(parsed, def)
    base.def = reconcileDef(def, base.data)
  } catch (e) {
    base.error = (e as Error).message
  }
  return base
}

function serialize(doc: Doc): string {
  return doc.data ? JSON.stringify(doc.data, null, 2) + "\n" : ""
}
const serializeSchema = (doc: Doc): string => (doc.def ? workbookToJsonSchemaText(doc.def) + "\n" : "")

/** The schema text stored next to a data file, or "" when it has none (or the host cannot read it). */
async function readSchemaFile(platform: Platform, file: string): Promise<string> {
  try {
    return await platform.readFile(toSchemaFileName(file))
  } catch {
    return ""
  }
}

/** Workspace files are bare names; everything else (absolute paths, untitled and picker keys) lives elsewhere. */
export const isWorkspaceKey = (key: string) => !/[\\/]/.test(key)
export const docTitle = (key: string) => baseName(key)

/** The document in the active tab. */
export function activeDoc(): Doc | undefined {
  const { active, docs } = useStore.getState()
  return active ? docs[active] : undefined
}

let untitledCount = 0

/**
 * Writes the schema next to its data file when it changed. Returns the text now on disk. Where the host cannot write there
 * (a file opened without folder access in a browser) the data is still saved and the schema stays an explicit export.
 */
async function writeSchemaFile(platform: Platform, doc: Doc): Promise<string> {
  const text = serializeSchema(doc)
  if (!text || text === doc.schemaSaved) return doc.schemaSaved
  try {
    await platform.writeFile(toSchemaFileName(doc.file), text)
    return text
  } catch {
    useStore.getState().toast(`Saved the data, but the schema could not be saved next to it. Use “Export schema” to keep it.`, "error")
    return doc.schemaSaved
  }
}

export const useStore = create<State>((set, get) => {
  const patchDoc = (file: string, fn: (d: Doc) => Doc) =>
    set((s) => (s.docs[file] ? { docs: { ...s.docs, [file]: fn(s.docs[file]!) } } : s))

  return {
    platform: null,
    location: "",
    files: [],
    docs: {},
    tabs: [],
    pinned: [],
    active: null,
    palette: "closed",
    help: false,
    sidebar: true,
    structure: false,
    problems: true,
    theme: loadTheme(),
    toasts: [],
    prompt: null,
    focusTick: 0,

    async init(platform) {
      applyTheme(get().theme)
      set({ platform, location: await platform.location() })
      await get().refreshFiles()
      platform.onWorkspaceChanged?.(() => void get().reloadClean())
    },

    async refreshFiles() {
      const p = get().platform
      if (!p) return
      set({ files: (await p.listFiles()).filter((f) => f.endsWith(".json")) })
    },

    async reloadClean() {
      const { platform, docs } = get()
      if (!platform) return
      await get().refreshFiles()
      for (const doc of Object.values(docs)) {
        if (doc.dirty || doc.untitled || doc.bound || !isWorkspaceKey(doc.file)) continue
        if (!get().files.includes(doc.file)) {
          get().closeTab(doc.file)
          continue
        }
        try {
          const text = await platform.readFile(doc.file)
          const schemaText = await readSchemaFile(platform, doc.file)
          if (text === doc.saved && schemaText === doc.schemaSaved) continue
          const fresh = parseDoc(doc.file, text, schemaText)
          fresh.sel = doc.sel
          set((s) => ({ docs: { ...s.docs, [doc.file]: fresh } }))
        } catch {
          /* file vanished mid-read */
        }
      }
    },

    async openFile(file) {
      const { platform, docs, tabs } = get()
      if (!platform) return
      // A schema file is not edited on its own: it starts a new data file with that structure.
      if (fileKind(file) === "schema") return get().newDataFromSchema(file)
      if (!docs[file]) {
        try {
          const doc = parseDoc(file, await platform.readFile(file), await readSchemaFile(platform, file))
          set((s) => ({ docs: { ...s.docs, [file]: doc } }))
        } catch (e) {
          get().toast(`Could not open ${file}: ${(e as Error).message}`, "error")
          return
        }
      }
      set({ tabs: tabs.includes(file) ? tabs : [...tabs, file], active: file })
      get().requestFocus()
    },

    async loadBound(file, def) {
      const { platform, docs } = get()
      if (!platform) return
      try {
        const text = await platform.readFile(file)
        const parsed = parseWorkbookDataText(text)
        const data = ensureStructure(parsed, def)
        const keep = docs[file]
        set((st) => ({ docs: { ...st.docs, [file]: { ...(keep ?? { file, dirty: false, saved: text, schemaSaved: "", sel: emptySel(), past: [], future: [] }), data, def, bound: true, error: undefined, dirty: keep?.dirty || data !== parsed } } }))
      } catch (e) {
        get().toast(`Could not read ${file}: ${(e as Error).message}`, "error")
      }
    },

    closeTab(file) {
      set((s) => {
        const tabs = s.tabs.filter((t) => t !== file)
        const docs = { ...s.docs }
        delete docs[file]
        let active = s.active
        if (active === file) {
          const i = s.tabs.indexOf(file)
          active = tabs[Math.min(i, tabs.length - 1)] ?? null
        }
        return { tabs, docs, active, pinned: s.pinned.filter((t) => t !== file) }
      })
    },

    closeMany(files) {
      const { docs } = get()
      const dirty = files.filter((f) => docs[f]?.dirty)
      if (dirty.length && typeof window !== "undefined" && !window.confirm(dirty.length === 1 ? `${docTitle(dirty[0]!)} has unsaved changes. Close without saving?` : `${dirty.length} files have unsaved changes. Close them without saving?`)) return
      for (const f of files) get().closeTab(f)
    },

    togglePin(file) {
      set((s) => {
        const pinned = s.pinned.includes(file) ? s.pinned.filter((t) => t !== file) : [...s.pinned, file]
        // Pinned tabs come first, in the order they were pinned.
        const rest = s.tabs.filter((t) => !pinned.includes(t))
        return { pinned, tabs: [...pinned.filter((t) => s.tabs.includes(t)), ...rest] }
      })
    },

    cycleTab(dir) {
      const { tabs, active } = get()
      if (tabs.length < 2 || !active) return
      const i = tabs.indexOf(active)
      set({ active: tabs[(i + dir + tabs.length) % tabs.length]! })
      get().requestFocus()
    },

    async save(file) {
      const { platform, docs, active } = get()
      const target = file ?? active
      const doc = target ? docs[target] : undefined
      if (!platform || !doc || doc.error) return
      if (doc.untitled) {
        await get().saveAs(doc.file)
        return
      }
      try {
        const text = serialize(doc)
        await platform.writeFile(doc.file, text)
        const schemaSaved = doc.bound ? doc.schemaSaved : await writeSchemaFile(platform, doc)
        patchDoc(doc.file, (d) => ({ ...d, dirty: false, saved: text, schemaSaved }))
        get().toast(`Saved ${docTitle(doc.file)}`)
      } catch (e) {
        get().toast(`Save failed: ${(e as Error).message}`, "error")
      }
    },

    async saveAs(file) {
      const { platform, docs, active } = get()
      const key = file ?? active
      const doc = key ? docs[key] : undefined
      if (!platform || !doc || doc.error || !key) return false
      const text = serialize(doc)
      const suggested = doc.untitled && /^Untitled-\d+\./.test(docTitle(key)) ? `${(doc.data?.name ?? "workbook").replace(/[^A-Za-z0-9._-]+/g, "_")}${DATA_EXT}` : docTitle(key)
      let target: string | null = null
      try {
        if (platform.saveAs) target = (await platform.saveAs(suggested, text))?.key ?? null
        else {
          // No file picker here (older browsers): save into the workspace under a name the user gives.
          target = await new Promise<string | null>((resolve) =>
            get().askPrompt({
              title: "Save as",
              label: "File name",
              initial: stripExt(suggested),
              confirmLabel: "Save",
              onSubmit: async (v) => {
                const base = stripExt(v.trim()).replace(/[^A-Za-z0-9._-]+/g, "_")
                if (!base) return resolve(null)
                const name = base + DATA_EXT
                if (get().files.includes(name) && name !== key && !window.confirm(`${name} already exists. Overwrite it?`)) return resolve(null)
                await platform.writeFile(name, text)
                resolve(name)
              },
            }),
          )
        }
      } catch (e) {
        get().toast(`Save failed: ${(e as Error).message}`, "error")
        return false
      }
      if (!target) return false
      // The schema goes next to the data file it now belongs to.
      const schemaSaved = await writeSchemaFile(platform, { ...doc, file: target, schemaSaved: "" })
      // The tab moves to the new file (like VS Code); an already-open tab for that file is replaced.
      set((s) => {
        const moved: Doc = { ...s.docs[key]!, file: target!, untitled: undefined, dirty: false, saved: text, schemaSaved }
        const docs = { ...s.docs }
        delete docs[key]
        docs[target!] = moved
        const tabs = s.tabs.map((t) => (t === key ? target! : t)).filter((t, i, all) => all.indexOf(t) === i)
        const pinned = s.pinned.map((t) => (t === key ? target! : t))
        return { docs, tabs, pinned, active: s.active === key ? target! : s.active }
      })
      // A new file's placeholder workbook name (untitled_1) becomes the name it was saved under.
      const placed = get().docs[target]
      const name = stripExt(stripExt(docTitle(target))).replace(/[^A-Za-z0-9._-]+/g, "_")
      if (placed?.data && placed.def && /^untitled_\d+$/.test(placed.data.name) && name) {
        const named: Doc = { ...placed, data: { ...placed.data, name }, def: { ...placed.def, name } }
        try {
          await platform.writeFile(target, serialize(named))
          const again = await writeSchemaFile(platform, { ...named, schemaSaved: "" })
          patchDoc(target, () => ({ ...named, saved: serialize(named), schemaSaved: again }))
        } catch {
          /* the first save stands; the workbook keeps its placeholder name */
        }
      }
      await get().refreshFiles()
      get().toast(`Saved ${docTitle(target)}`)
      return true
    },

    requestClose(file) {
      const doc = get().docs[file]
      if (doc?.dirty && typeof window !== "undefined" && !window.confirm(`${docTitle(file)} has unsaved changes. Close without saving?`)) return
      get().closeTab(file)
    },

    async saveAll() {
      for (const d of Object.values(get().docs)) if (d.dirty) await get().save(d.file)
    },

    async exportActive() {
      const { platform, docs, active } = get()
      const doc = active ? docs[active] : undefined
      if (!platform || !doc || doc.error) return
      const name = await platform.exportFile(doc.file, serialize(doc))
      if (name) get().toast(`Exported ${name}`)
    },

    newData() {
      const n = ++untitledCount
      get().openUntitled(`untitled://${n}/Untitled-${n}${DATA_EXT}`, { name: `untitled_${n}`, sheets: [{ name: "sheet_1", blocks: [] }] })
    },

    async newDataFromSchema(schemaFile) {
      const { platform } = get()
      if (!platform) return
      try {
        const def = jsonSchemaToWorkbook(JSON.parse(await platform.readFile(schemaFile)))
        const n = ++untitledCount
        // The new file reuses the schema's name prefix: report.schema.json becomes report.data.json.
        get().openUntitled(`untitled://${n}/${stripExt(docTitle(schemaFile))}${DATA_EXT}`, def)
      } catch (e) {
        get().toast(`Could not read ${docTitle(schemaFile)}: ${(e as Error).message}`, "error")
      }
    },

    openUntitled(file, def) {
      const data = createEmptyData(def) as WorkbookData
      const doc: Doc = { file, untitled: true, data, def, dirty: true, saved: "", schemaSaved: "", sel: emptySel(), past: [], future: [] }
      set((s) => ({ docs: { ...s.docs, [file]: doc }, tabs: [...s.tabs, file], active: file }))
      get().requestFocus()
    },

    async importSchema() {
      const { platform } = get()
      if (!platform) return
      try {
        const picked = await platform.openFileDialog()
        if (!picked) return
        const n = ++untitledCount
        get().openUntitled(`untitled://${n}/${stripExt(stripExt(picked.name))}${DATA_EXT}`, jsonSchemaToWorkbook(JSON.parse(picked.text)))
      } catch (e) {
        get().toast(`Could not import that schema: ${(e as Error).message}`, "error")
      }
    },

    async exportSchema(file) {
      const { platform, docs } = get()
      const doc = docs[file]
      if (!platform || !doc?.def) return
      const name = await platform.exportFile(toSchemaFileName(docTitle(file)), serializeSchema(doc))
      if (name) get().toast(`Exported ${name}`)
    },

    async openFromDisk() {
      const { platform } = get()
      if (!platform) return
      if (!platform.openFromDisk) {
        // No file picker with in-place access here: copy the file into browser storage instead.
        const picked = await platform.openFileDialog()
        if (!picked) return
        let file = picked.name.endsWith(".json") ? picked.name : `${picked.name}.json`
        if (fileKind(file) === "data") file = toDataFileName(file)
        if (get().files.includes(file) && !window.confirm(`${file} already exists in browser storage. Overwrite it?`)) return
        await platform.writeFile(file, picked.text)
        await get().refreshFiles()
        set((s) => {
          const docs = { ...s.docs }
          delete docs[file]
          return { docs }
        })
        await get().openFile(file)
        return
      }
      const picked = await platform.openFromDisk()
      if (!picked?.length) return
      for (const { key, text } of picked) {
        if (fileKind(key) === "schema") {
          // A schema file starts a new data file with that structure.
          try {
            const n = ++untitledCount
            get().openUntitled(`untitled://${n}/${stripExt(docTitle(key))}${DATA_EXT}`, jsonSchemaToWorkbook(JSON.parse(text)))
          } catch (e) {
            get().toast(`Could not read ${docTitle(key)}: ${(e as Error).message}`, "error")
          }
          continue
        }
        if (!get().docs[key]) {
          const doc = parseDoc(key, text, await readSchemaFile(platform, key))
          set((s) => ({ docs: { ...s.docs, [key]: doc } }))
        }
        set((s) => ({ tabs: s.tabs.includes(key) ? s.tabs : [...s.tabs, key], active: key }))
      }
      get().requestFocus()
    },

    async deleteFile(file) {
      const { platform } = get()
      if (!platform) return
      await platform.deleteFile(file)
      // A data file takes its schema with it.
      const sidecar = toSchemaFileName(file)
      if (fileKind(file) === "data" && get().files.includes(sidecar)) await platform.deleteFile(sidecar)
      get().closeTab(file)
      await get().refreshFiles()
    },

    async renameFile(file, rawName) {
      const { platform } = get()
      if (!platform) return false
      const ext = extOf(file) || DATA_EXT
      const base = stripExt(rawName.trim()).replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^\.+/, "")
      if (!base) return false
      const name = base + ext
      if (name === file) return true
      if (get().files.includes(name)) {
        get().toast(`${name} already exists`, "error")
        return false
      }
      try {
        if (get().docs[file]?.dirty) await get().save(file)
        await platform.writeFile(name, await platform.readFile(file))
        // The schema file moves along, so the pair stays together.
        const oldSidecar = toSchemaFileName(file)
        const hasSidecar = fileKind(file) === "data" && get().files.includes(oldSidecar)
        if (hasSidecar) await platform.writeFile(toSchemaFileName(name), await platform.readFile(oldSidecar))
        await get().refreshFiles()
        // Move the open tab to the new name before the old file goes, so a folder watcher never sees it vanish.
        set((s) => {
          const doc = s.docs[file]
          if (!doc) return {}
          const docs = { ...s.docs }
          delete docs[file]
          docs[name] = { ...doc, file: name }
          return { docs, tabs: s.tabs.map((t) => (t === file ? name : t)), pinned: s.pinned.map((t) => (t === file ? name : t)), active: s.active === file ? name : s.active }
        })
        await platform.deleteFile(file)
        if (hasSidecar) await platform.deleteFile(oldSidecar)
        await get().refreshFiles()
        return true
      } catch (e) {
        get().toast(`Could not rename ${file}: ${(e as Error).message}`, "error")
        await get().refreshFiles()
        return false
      }
    },

    async duplicateFile(file) {
      const { platform } = get()
      if (!platform) return
      const ext = extOf(file) || DATA_EXT
      const base = stripExt(file)
      let name = `${base}_copy${ext}`
      for (let i = 2; get().files.includes(name); i++) name = `${base}_copy${i}${ext}`
      try {
        const open = get().docs[file]
        await platform.writeFile(name, open ? serialize(open) : await platform.readFile(file))
        if (fileKind(file) === "data") {
          const schemaText = open ? serializeSchema(open) : await readSchemaFile(platform, file)
          if (schemaText) await platform.writeFile(toSchemaFileName(name), schemaText)
        }
        await get().refreshFiles()
        await get().openFile(name)
      } catch (e) {
        get().toast(`Could not duplicate ${file}: ${(e as Error).message}`, "error")
      }
    },

    updateDoc: patchDoc,

    mutateSchema(file, fn) {
      patchDoc(file, (d) => {
        if (!d.def) return d
        const next = structuredClone(d.def)
        fn(next)
        return {
          ...d,
          def: next,
          dirty: true,
          past: [...d.past, { t: "schema" as const, before: d.def }].slice(-MAX_HISTORY),
          future: [],
        }
      })
    },

    mutateBlock(file, sheet, block, fn, defFn) {
      patchDoc(file, (d) => {
        const current = d.data?.sheets[sheet]?.blocks[block]
        if (!d.data || !d.def || !current) return d
        const next = structuredClone(current)
        fn(next)
        // An instance of a model cannot change the model's structure from the grid: fields are added and changed in the model.
        if (d.bound && structureKey(next) !== structureKey(current)) {
          queueMicrotask(() => get().toast("The model defines the fields. Add or change them in the Structure tab, or type a new header to add a field.", "error"))
          return d
        }
        const data: WorkbookData = {
          ...d.data,
          sheets: d.data.sheets.map((s, si) => (si === sheet ? { ...s, blocks: s.blocks.map((b, bi) => (bi === block ? next : b)) } : s)),
        }
        return { ...d, data, def: d.bound ? d.def : followData(d.def, data, defFn), dirty: true, past: [...d.past, { t: "block" as const, sheet, block, before: current, def: d.def }].slice(-MAX_HISTORY), future: [] }
      })
    },

    mutateWorkbook(file, fn, defFn) {
      patchDoc(file, (d) => {
        if (!d.data || !d.def) return d
        const next = structuredClone(d.data)
        fn(next)
        return { ...d, data: next, def: d.bound ? d.def : followData(d.def, next, defFn), dirty: true, past: [...d.past, { t: "data" as const, before: d.data, def: d.def }].slice(-MAX_HISTORY), future: [] }
      })
    },

    undo() {
      const file = get().active
      if (file) patchDoc(file, (d) => travel(d, "past", "future"))
    },
    redo() {
      const file = get().active
      if (file) patchDoc(file, (d) => travel(d, "future", "past"))
    },

    setSel(file, patch) {
      patchDoc(file, (d) => {
        const keepsRange = "fr" in patch || "fc" in patch || "mode" in patch
        return { ...d, sel: { ...d.sel, ...(keepsRange ? {} : { fr: undefined, fc: undefined, mode: undefined }), ...patch } }
      })
    },
    setPalette: (palette) => set({ palette }),
    setHelp: (help) => set({ help }),
    toggleSidebar: () => set((s) => ({ sidebar: !s.sidebar })),
    setStructure: (structure) => set({ structure }),
    toggleStructure: () => set((s) => ({ structure: !s.structure })),
    toggleProblems: () => set((s) => ({ problems: !s.problems })),
    setTheme(theme) {
      applyTheme(theme)
      set({ theme })
    },
    toast(message, tone = "info") {
      const id = toastId++
      set((s) => ({ toasts: [...s.toasts, { id, message, tone }] }))
      setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 3500)
    },
    askPrompt: (prompt) => set({ prompt }),
    requestFocus: () => set((s) => ({ focusTick: s.focusTick + 1 })),
  }
})

/** The schema after a data edit: `defFn` first (renames, type changes), then the structure is brought in line with the data. */
function followData(def: WorkbookDef, data: WorkbookData, defFn?: (def: WorkbookDef) => void): WorkbookDef {
  let base = def
  if (defFn) {
    base = structuredClone(def)
    defFn(base)
  }
  return reconcileDef(base, data)
}

function travel(d: Doc, from: "past" | "future", to: "past" | "future"): Doc {
  const entry = d[from][d[from].length - 1]
  if (!entry || !d.def || !d.data) return d
  const rest = d[from].slice(0, -1)
  if (entry.t === "schema") {
    return { ...d, def: entry.before, dirty: true, [from]: rest, [to]: [...d[to], { t: "schema", before: d.def }] }
  }
  if (entry.t === "data") {
    return { ...d, data: entry.before, def: entry.def, dirty: true, [from]: rest, [to]: [...d[to], { t: "data", before: d.data, def: d.def }] }
  }
  const current = d.data.sheets[entry.sheet]?.blocks[entry.block]
  if (!current) return d
  const data: WorkbookData = {
    ...d.data,
    sheets: d.data.sheets.map((s, si) => (si === entry.sheet ? { ...s, blocks: s.blocks.map((b, bi) => (bi === entry.block ? entry.before : b)) } : s)),
  }
  return { ...d, data, def: entry.def, dirty: true, [from]: rest, [to]: [...d[to], { t: "block", sheet: entry.sheet, block: entry.block, before: current, def: d.def }] }
}
