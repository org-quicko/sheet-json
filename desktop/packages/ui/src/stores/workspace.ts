import { create } from "zustand"
import {
  createEmptyData,
  jsonSchemaToWorkbook,
  inferWorkbookDef,
  parseWorkbookDataText,
  toIdentifier,
  workbookToJsonSchemaText,
  newWorkbook,
  type BlockData,
  type FieldType,
  type WorkbookData,
  type WorkbookDef,
} from "@sheet-tools/core"
import type { Platform } from "#lib/platform"
import { findDef } from "#lib/workbook"
import { baseName, extOf, fileKind, stripExt, toDataFileName, DATA_EXT, SCHEMA_EXT } from "#lib/utils"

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

type HistoryEntry =
  | { t: "schema"; before: WorkbookDef }
  | { t: "block"; sheet: number; block: number; before: BlockData }
  | { t: "data"; before: WorkbookData }

export interface Doc {
  file: string
  kind: "schema" | "data"
  /** A new file that has never been saved: Save asks where to put it. */
  untitled?: boolean
  def?: WorkbookDef
  data?: WorkbookData
  error?: string
  dirty: boolean
  /** Text last read from or written to disk; lets reloads skip our own writes. */
  saved: string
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
  schemas: Record<string, WorkbookDef>
  docs: Record<string, Doc>
  tabs: string[]
  active: string | null
  palette: PaletteMode
  help: boolean
  sidebar: boolean
  /** The field details panel on the right (like VS Code's secondary side bar). */
  details: boolean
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
  cycleTab(dir: 1 | -1): void
  save(file?: string): Promise<void>
  saveAll(): Promise<void>
  exportActive(): Promise<void>
  /** New untitled schema (not on disk until saved). */
  newSchema(): void
  /** New untitled data file shaped by a schema. */
  newDataFromSchema(schemaFile: string): void
  /** New untitled schema inferred from a data file (open or in the workspace): column types, nullability, structure. */
  newSchemaFromData(dataFile: string): Promise<void>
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
  mutateSchema(file: string, fn: (def: WorkbookDef) => void): void
  mutateBlock(file: string, sheet: number, block: number, fn: (b: BlockData) => void): void
  /** Structural edits to a data workbook (add, rename, remove sheets). One undo step restores the whole workbook. */
  mutateWorkbook(file: string, fn: (w: WorkbookData) => void): void
  undo(): void
  redo(): void
  setSel(file: string, patch: Partial<Selection>): void
  setPalette(mode: PaletteMode): void
  setHelp(v: boolean): void
  toggleSidebar(): void
  setDetails(open: boolean): void
  toggleDetails(): void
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

export function parseDoc(file: string, text: string): Doc {
  const base: Doc = { file, kind: fileKind(file), dirty: false, saved: text, sel: emptySel(), past: [], future: [] }
  try {
    if (base.kind === "schema") base.def = jsonSchemaToWorkbook(JSON.parse(text))
    else base.data = parseWorkbookDataText(text)
  } catch (e) {
    base.error = (e as Error).message
  }
  return base
}

function serialize(doc: Doc): string {
  if (doc.kind === "schema" && doc.def) return workbookToJsonSchemaText(doc.def) + "\n"
  if (doc.data) return JSON.stringify(doc.data, null, 2) + "\n"
  return ""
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

export const useStore = create<State>((set, get) => {
  const patchDoc = (file: string, fn: (d: Doc) => Doc) =>
    set((s) => (s.docs[file] ? { docs: { ...s.docs, [file]: fn(s.docs[file]!) } } : s))

  const loadSchemas = async (platform: Platform, files: string[]) => {
    const schemas: Record<string, WorkbookDef> = {}
    await Promise.all(
      files
        .filter((f) => fileKind(f) === "schema")
        .map(async (f) => {
          try {
            schemas[f] = jsonSchemaToWorkbook(JSON.parse(await platform.readFile(f)))
          } catch {
            /* unreadable schemas are simply not used for validation */
          }
        }),
    )
    return schemas
  }

  return {
    platform: null,
    location: "",
    files: [],
    schemas: {},
    docs: {},
    tabs: [],
    active: null,
    palette: "closed",
    help: false,
    sidebar: true,
    details: false,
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
      const files = (await p.listFiles()).filter((f) => f.endsWith(".json"))
      const schemas = await loadSchemas(p, files)
      // Schemas open from outside the workspace still validate the data that names them.
      for (const d of Object.values(get().docs)) if (d.kind === "schema" && d.def && !isWorkspaceKey(d.file)) schemas[d.file] = d.def
      set({ files, schemas })
    },

    async reloadClean() {
      const { platform, docs } = get()
      if (!platform) return
      await get().refreshFiles()
      for (const doc of Object.values(docs)) {
        if (doc.dirty || doc.untitled || !isWorkspaceKey(doc.file)) continue
        if (!get().files.includes(doc.file)) {
          get().closeTab(doc.file)
          continue
        }
        try {
          const text = await platform.readFile(doc.file)
          if (text === doc.saved) continue
          const fresh = parseDoc(doc.file, text)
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
      if (!docs[file]) {
        try {
          const doc = parseDoc(file, await platform.readFile(file))
          set((s) => ({ docs: { ...s.docs, [file]: doc } }))
        } catch (e) {
          get().toast(`Could not open ${file}: ${(e as Error).message}`, "error")
          return
        }
      }
      set({ tabs: tabs.includes(file) ? tabs : [...tabs, file], active: file })
      get().requestFocus()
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
        return { tabs, docs, active }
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
        patchDoc(doc.file, (d) => ({ ...d, dirty: false, saved: text }))
        if (doc.kind === "schema" && doc.def) set((s) => ({ schemas: { ...s.schemas, [doc.file]: doc.def! } }))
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
      const wb = doc.kind === "schema" ? doc.def?.name : doc.data?.name
      const suggested = doc.untitled && /^Untitled-\d+\./.test(docTitle(key)) ? `${(wb ?? "workbook").replace(/[^A-Za-z0-9._-]+/g, "_")}${doc.kind === "schema" ? SCHEMA_EXT : DATA_EXT}` : docTitle(key)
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
                const name = base + (doc.kind === "schema" ? SCHEMA_EXT : DATA_EXT)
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
      // The tab moves to the new file (like VS Code); an already-open tab for that file is replaced.
      set((s) => {
        const moved: Doc = { ...s.docs[key]!, file: target!, untitled: undefined, dirty: false, saved: text }
        const docs = { ...s.docs }
        delete docs[key]
        docs[target!] = moved
        const tabs = s.tabs.map((t) => (t === key ? target! : t)).filter((t, i, all) => all.indexOf(t) === i)
        const schemas = { ...s.schemas }
        delete schemas[key]
        if (moved.kind === "schema" && moved.def) schemas[target!] = moved.def
        return { docs, tabs, schemas, active: s.active === key ? target! : s.active }
      })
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

    newSchema() {
      const n = ++untitledCount
      const file = `untitled://${n}/Untitled-${n}${SCHEMA_EXT}`
      const doc: Doc = { file, kind: "schema", untitled: true, def: newWorkbook("new_workbook"), dirty: true, saved: "", sel: emptySel(), past: [], future: [] }
      set((s) => ({ docs: { ...s.docs, [file]: doc }, tabs: [...s.tabs, file], active: file }))
      get().requestFocus()
    },

    newDataFromSchema(schemaFile) {
      const def = get().schemas[schemaFile] ?? get().docs[schemaFile]?.def
      if (!def) return
      const n = ++untitledCount
      // The new file reuses the schema's name prefix: report.schema.json becomes report.data.json.
      const file = `untitled://${n}/${stripExt(docTitle(schemaFile))}${DATA_EXT}`
      const doc: Doc = { file, kind: "data", untitled: true, data: createEmptyData(def) as WorkbookData, dirty: true, saved: "", sel: emptySel(), past: [], future: [] }
      set((s) => ({ docs: { ...s.docs, [file]: doc }, tabs: [...s.tabs, file], active: file }))
      get().requestFocus()
    },

    async newSchemaFromData(dataFile) {
      let data = get().docs[dataFile]?.data
      if (!data) {
        const { platform } = get()
        try {
          data = parseWorkbookDataText(await platform!.readFile(dataFile))
        } catch (e) {
          return get().toast(`Could not read ${docTitle(dataFile)}: ${(e as Error).message}`, "error")
        }
      }
      const n = ++untitledCount
      // The new file reuses the data file's name prefix: march.data.json becomes march.schema.json.
      const file = `untitled://${n}/${stripExt(docTitle(dataFile))}${SCHEMA_EXT}`
      const doc: Doc = { file, kind: "schema", untitled: true, def: inferWorkbookDef(data), dirty: true, saved: "", sel: emptySel(), past: [], future: [] }
      set((s) => ({ docs: { ...s.docs, [file]: doc }, tabs: [...s.tabs, file], active: file }))
      get().toast(`Schema generated from ${docTitle(dataFile)}. Save it to keep it.`)
      get().requestFocus()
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
        if (!get().docs[key]) {
          const doc = parseDoc(key, text)
          set((s) => ({ docs: { ...s.docs, [key]: doc } }))
          if (doc.kind === "schema" && doc.def) set((s) => ({ schemas: { ...s.schemas, [key]: doc.def! } }))
        }
        set((s) => ({ tabs: s.tabs.includes(key) ? s.tabs : [...s.tabs, key], active: key }))
      }
      get().requestFocus()
    },

    async deleteFile(file) {
      const { platform } = get()
      if (!platform) return
      await platform.deleteFile(file)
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
        await get().refreshFiles()
        // Move the open tab to the new name before the old file goes, so a folder watcher never sees it vanish.
        set((s) => {
          const doc = s.docs[file]
          if (!doc) return {}
          const docs = { ...s.docs }
          delete docs[file]
          docs[name] = { ...doc, file: name }
          return { docs, tabs: s.tabs.map((t) => (t === file ? name : t)), active: s.active === file ? name : s.active }
        })
        await platform.deleteFile(file)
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

    mutateBlock(file, sheet, block, fn) {
      patchDoc(file, (d) => {
        const current = d.data?.sheets[sheet]?.blocks[block]
        if (!d.data || !current) return d
        const next = structuredClone(current)
        fn(next)
        const data: WorkbookData = {
          ...d.data,
          sheets: d.data.sheets.map((s, si) => (si === sheet ? { ...s, blocks: s.blocks.map((b, bi) => (bi === block ? next : b)) } : s)),
        }
        return { ...d, data, dirty: true, past: [...d.past, { t: "block" as const, sheet, block, before: current }].slice(-MAX_HISTORY), future: [] }
      })
    },

    mutateWorkbook(file, fn) {
      patchDoc(file, (d) => {
        if (!d.data) return d
        const next = structuredClone(d.data)
        fn(next)
        return { ...d, data: next, dirty: true, past: [...d.past, { t: "data" as const, before: d.data }].slice(-MAX_HISTORY), future: [] }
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
    setDetails: (details) => set({ details }),
    toggleDetails: () => set((s) => ({ details: !s.details })),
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

function travel(d: Doc, from: "past" | "future", to: "past" | "future"): Doc {
  const entry = d[from][d[from].length - 1]
  if (!entry) return d
  const rest = d[from].slice(0, -1)
  if (entry.t === "schema" && d.def) {
    return { ...d, def: entry.before, dirty: true, [from]: rest, [to]: [...d[to], { t: "schema", before: d.def }] }
  }
  if (entry.t === "data" && d.data) {
    return { ...d, data: entry.before, dirty: true, [from]: rest, [to]: [...d[to], { t: "data", before: d.data }] }
  }
  if (entry.t === "block" && d.data) {
    const current = d.data.sheets[entry.sheet]?.blocks[entry.block]
    if (!current) return d
    const data: WorkbookData = {
      ...d.data,
      sheets: d.data.sheets.map((s, si) =>
        si === entry.sheet ? { ...s, blocks: s.blocks.map((b, bi) => (bi === entry.block ? entry.before : b)) } : s,
      ),
    }
    return { ...d, data, dirty: true, [from]: rest, [to]: [...d[to], { t: "block", sheet: entry.sheet, block: entry.block, before: current }] }
  }
  return d
}

