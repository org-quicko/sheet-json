import { create } from "zustand"
import {
  createEmptyData,
  jsonSchemaToWorkbook,
  parseWorkbookDataText,
  toIdentifier,
  workbookToJsonSchemaText,
  newWorkbook,
  type BlockData,
  type WorkbookData,
  type WorkbookDef,
} from "@sheet-tools/core"
import type { Platform } from "./platform"
import { fileKind, stripExt } from "./utils"

export interface Selection {
  sheet: number
  block: number
  field: number
  r: number
  c: number
}

type HistoryEntry =
  | { t: "schema"; before: WorkbookDef }
  | { t: "block"; sheet: number; block: number; before: BlockData }

export interface Doc {
  file: string
  kind: "schema" | "data"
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
  createSchema(name: string): Promise<void>
  createDataFromSchema(schemaFile: string, name?: string): Promise<void>
  importFromDisk(): Promise<void>
  deleteFile(file: string): Promise<void>
  /** Renames a workspace file (the extension is kept) and keeps its tab open. Resolves false if refused. */
  renameFile(file: string, name: string): Promise<boolean>
  duplicateFile(file: string): Promise<void>
  mutateSchema(file: string, fn: (def: WorkbookDef) => void): void
  mutateBlock(file: string, sheet: number, block: number, fn: (b: BlockData) => void): void
  undo(): void
  redo(): void
  setSel(file: string, patch: Partial<Selection>): void
  setPalette(mode: PaletteMode): void
  setHelp(v: boolean): void
  toggleSidebar(): void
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

function parseDoc(file: string, text: string): Doc {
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
      set({ files, schemas })
    },

    async reloadClean() {
      const { platform, docs } = get()
      if (!platform) return
      await get().refreshFiles()
      for (const doc of Object.values(docs)) {
        if (doc.dirty) continue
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
      try {
        const text = serialize(doc)
        await platform.writeFile(doc.file, text)
        patchDoc(doc.file, (d) => ({ ...d, dirty: false, saved: text }))
        if (doc.kind === "schema" && doc.def) set((s) => ({ schemas: { ...s.schemas, [doc.file]: doc.def! } }))
        get().toast(`Saved ${doc.file}`)
      } catch (e) {
        get().toast(`Save failed: ${(e as Error).message}`, "error")
      }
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

    async createSchema(rawName) {
      const { platform } = get()
      const name = toIdentifier(rawName)
      if (!platform || !name) return
      const file = `${name}.schema.json`
      if (get().files.includes(file)) {
        get().toast(`${file} already exists`, "error")
        return
      }
      await platform.writeFile(file, workbookToJsonSchemaText(newWorkbook(name)) + "\n")
      await get().refreshFiles()
      await get().openFile(file)
    },

    async createDataFromSchema(schemaFile, rawName) {
      const { platform, schemas } = get()
      const def = schemas[schemaFile]
      if (!platform || !def) return
      const base = toIdentifier(rawName ?? stripExt(schemaFile)) || def.name
      let file = `${base}.json`
      for (let i = 2; get().files.includes(file); i++) file = `${base}_${i}.json`
      await platform.writeFile(file, JSON.stringify(createEmptyData(def), null, 2) + "\n")
      await get().refreshFiles()
      await get().openFile(file)
    },

    async importFromDisk() {
      const { platform } = get()
      if (!platform) return
      const picked = await platform.openFileDialog()
      if (!picked) return
      let file = picked.name
      if (!file.endsWith(".json")) file += ".json"
      if (get().files.includes(file)) {
        const ok = typeof window === "undefined" || window.confirm(`${file} already exists in this workspace. Overwrite it?`)
        if (!ok) return
      }
      await platform.writeFile(file, picked.text)
      await get().refreshFiles()
      set((s) => {
        const docs = { ...s.docs }
        delete docs[file]
        return { docs }
      })
      await get().openFile(file)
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
      const ext = fileKind(file) === "schema" ? ".schema.json" : ".json"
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
      const ext = fileKind(file) === "schema" ? ".schema.json" : ".json"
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

    undo() {
      const file = get().active
      if (file) patchDoc(file, (d) => travel(d, "past", "future"))
    },
    redo() {
      const file = get().active
      if (file) patchDoc(file, (d) => travel(d, "future", "past"))
    },

    setSel(file, patch) {
      patchDoc(file, (d) => ({ ...d, sel: { ...d.sel, ...patch } }))
    },
    setPalette: (palette) => set({ palette }),
    setHelp: (help) => set({ help }),
    toggleSidebar: () => set((s) => ({ sidebar: !s.sidebar })),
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

