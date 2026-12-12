/**
 * The data modeler: a model (schema file) is the source of truth, and data files are instances bound to it. Every change to the
 * model is a `ModelOp`; applying one migrates the model and all its instances together, after showing what it would do.
 */
import { create } from "zustand"
import {
  applyOp,
  createEmptyData,
  hasImpact,
  inferWorkbookDef,
  jsonSchemaToWorkbook,
  migrateData,
  opError,
  parseWorkbookDataText,
  workbookToJsonSchemaText,
  type Impact,
  type ModelOp,
  type WorkbookData,
  type WorkbookDef,
} from "@sheet-tools/core"
import { useStore } from "#stores/workspace"
import { fileKind, stripExt, DATA_EXT, SCHEMA_EXT } from "#lib/utils"

export interface Model {
  file: string
  def: WorkbookDef
  /** Text last read from or written to disk. */
  saved: string
  dirty: boolean
}

/** What an op would do to each bound data file, shown before it is applied. */
export interface Preview {
  op: ModelOp
  files: { file: string; impact: Impact }[]
}

export type BlockTab = "schema" | "data"

interface ModelerState {
  /** Whether the app shows the modeler instead of the file editor. */
  active: boolean
  model: Model | null
  /** Schema files in the workspace: the models one can open. */
  models: string[]
  /** The workbook name each schema file declares: how a data file finds its schema. */
  schemaNames: Record<string, string>
  /** Workspace data files whose workbook is named like the model: its instances. */
  instances: string[]
  sel: { sheet: string; block: string } | null
  tab: BlockTab
  dataFile: string | null
  preview: Preview | null
  /** A field the Structure tab should bring into view and focus (set when the grid sends you there). */
  focusField: string | null

  setActive(on: boolean): void
  refresh(): Promise<void>
  openModel(file: string): Promise<void>
  /** Opens a schema file (and one of its blocks) in the Schema view. */
  openSchema(file: string, sheet?: string, block?: string): Promise<void>
  /** Opens a data file (and one of its blocks) in the Data view, bound to the schema that has its workbook name. */
  openData(file: string, sheet?: string, block?: string): Promise<void>
  newModel(name: string): Promise<void>
  /** Reverse engineering: a model inferred from an existing data file, which becomes its first instance. */
  generateFromData(dataFile: string): Promise<void>
  select(sheet: string, block: string): void
  setTab(tab: BlockTab): void
  /** Shows a field in the Schema tab. */
  openField(name: string): void
  setDataFile(file: string | null): Promise<void>
  createInstance(name: string): Promise<void>
  /** Validates an op, then applies it, or asks for confirmation first when it would change or delete data. Returns an error message or null. */
  requestOp(op: ModelOp): Promise<string | null>
  confirmPreview(): void
  cancelPreview(): void
  /** Saves the model and every unsaved instance. */
  saveAll(): Promise<void>
}

// The modeler is the app. The old file editor is only reachable with this flag (used by the drag-and-drop e2e).
const KEY = "sheet-tools:legacy-editor"
const toast = (m: string, tone: "info" | "error" = "info") => useStore.getState().toast(m, tone)
const platform = () => useStore.getState().platform
const serialize = (def: WorkbookDef) => workbookToJsonSchemaText(def) + "\n"
const stem = (file: string) => stripExt(stripExt(file))

async function loadDef(file: string): Promise<{ def: WorkbookDef; text: string }> {
  const text = await platform()!.readFile(file)
  return { def: jsonSchemaToWorkbook(JSON.parse(text)), text }
}

export const useModeler = create<ModelerState>((set, get) => {
  /** Loads the instance into the editor's store (with the model's schema) and returns its data. */
  const instanceData = async (file: string, def: WorkbookDef): Promise<WorkbookData | undefined> => {
    if (!useStore.getState().docs[file]?.bound) await useStore.getState().loadBound(file, def)
    return useStore.getState().docs[file]?.data
  }

  const apply = async (op: ModelOp) => {
    const { model, instances } = get()
    if (!model) return
    const loaded = (await Promise.all(instances.map(async (file) => [file, await instanceData(file, model.def)] as const))).filter((x): x is [string, WorkbookData] => !!x[1])
    const result = applyOp(model.def, loaded.map(([, d]) => d), op)
    loaded.forEach(([file], i) =>
      useStore.getState().updateDoc(file, (d) => ({ ...d, data: result.datas[i]!, def: result.def, bound: true, dirty: true, past: [], future: [] })),
    )
    // a rename carries the selection along
    const sel = get().sel
    let next = sel
    if (sel && op.t === "renameSheet" && sel.sheet === op.sheet) next = { ...sel, sheet: op.to }
    if (sel && op.t === "renameBlock" && sel.sheet === op.sheet && sel.block === op.block) next = { ...sel, block: op.to }
    if (sel && ((op.t === "removeSheet" && sel.sheet === op.sheet) || (op.t === "removeBlock" && sel.sheet === op.sheet && sel.block === op.block))) next = null
    set({ model: { ...model, def: result.def, dirty: true }, sel: next, preview: null })
  }

  return {
    active: (() => {
      try {
        return localStorage.getItem(KEY) !== "on"
      } catch {
        return false
      }
    })(),
    model: null,
    models: [],
    schemaNames: {},
    instances: [],
    sel: null,
    tab: "schema",
    dataFile: null,
    preview: null,
    focusField: null,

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
      const p = platform()
      if (!p) return
      await useStore.getState().refreshFiles()
      const files = useStore.getState().files
      const models = files.filter((f) => fileKind(f) === "schema")
      let { model } = get()
      if (!model && models[0]) {
        await get().openModel(models[0])
        model = get().model
      }
      const instances: string[] = []
      if (model) {
        for (const f of files.filter((x) => fileKind(x) === "data")) {
          try {
            if (parseWorkbookDataText(await p.readFile(f)).name === model.def.name) instances.push(f)
          } catch {
            /* not a readable data file: not an instance */
          }
        }
      }
      const schemaNames: Record<string, string> = {}
      for (const f of models) {
        try {
          schemaNames[f] = model?.file === f ? model.def.name : (await loadDef(f)).def.name
        } catch {
          /* not a readable schema */
        }
      }
      set({ models, schemaNames, instances, dataFile: get().dataFile && instances.includes(get().dataFile!) ? get().dataFile : null })
    },

    async openModel(file) {
      try {
        const { def, text } = await loadDef(file)
        const first = def.sheets.find((s) => s.blocks.length)
        set({ model: { file, def, saved: text, dirty: false }, sel: first ? { sheet: first.name, block: first.blocks[0]!.name } : null, tab: "schema", dataFile: null, preview: null })
        await get().refresh()
      } catch (e) {
        toast(`Could not open ${file}: ${(e as Error).message}`, "error")
      }
    },

    async openSchema(file, sheet, block) {
      if (get().model?.file !== file) {
        if (get().model?.dirty) await get().saveAll()
        await get().openModel(file)
      }
      const { model } = get()
      if (model && sheet && block) set({ sel: { sheet, block } })
      set({ tab: "schema" })
    },

    async openData(file, sheet, block) {
      const p = platform()
      if (!p) return
      try {
        const name = parseWorkbookDataText(await p.readFile(file)).name
        await get().refresh()
        const schema = Object.entries(get().schemaNames).find(([, n]) => n === name)?.[0]
        if (!schema) return toast(`There is no schema for “${name}”. Right-click ${file} and choose “Generate schema from this workbook”.`, "error")
        if (get().model?.file !== schema) {
          if (get().model?.dirty) await get().saveAll()
          await get().openModel(schema)
        }
        const { model, instances } = get()
        if (!model || !instances.includes(file)) return toast(`${file} does not belong to ${schema}.`, "error")
        await get().setDataFile(file)
        if (sheet && block) set({ sel: { sheet, block } })
        set({ tab: "data" })
      } catch (e) {
        toast(`Could not open ${file}: ${(e as Error).message}`, "error")
      }
    },

    async newModel(name) {
      const base = name.trim().replace(/[^A-Za-z0-9._-]+/g, "_")
      const file = base + SCHEMA_EXT
      if (!base) return
      if (useStore.getState().files.includes(file)) return toast(`${file} already exists`, "error")
      const def: WorkbookDef = { name: base, sheets: [{ name: "sheet_1", blocks: [] }] }
      await platform()!.writeFile(file, serialize(def))
      await get().openModel(file)
    },

    async generateFromData(dataFile) {
      const p = platform()
      if (!p) return
      try {
        const data = parseWorkbookDataText(await p.readFile(dataFile))
        const def = inferWorkbookDef(data)
        const file = `${stem(dataFile)}${SCHEMA_EXT}`
        if (useStore.getState().files.includes(file) && !window.confirm(`${file} already exists. Replace it with a model generated from ${dataFile}?`)) return
        await p.writeFile(file, serialize(def))
        await get().openModel(file)
        toast(`Generated ${file} from ${dataFile}`)
      } catch (e) {
        toast(`Could not generate a model: ${(e as Error).message}`, "error")
      }
    },

    select(sheet, block) {
      set({ sel: { sheet, block } })
    },
    setTab(tab) {
      set({ tab })
      const { dataFile, instances } = get()
      if (tab === "data" && !dataFile && instances[0]) void get().setDataFile(instances[0])
    },
    openField(name) {
      set({ tab: "schema", focusField: name })
    },

    async setDataFile(file) {
      const { model } = get()
      if (file && model) await instanceData(file, model.def)
      set({ dataFile: file })
    },

    async createInstance(name) {
      const { model } = get()
      const base = name.trim().replace(/[^A-Za-z0-9._-]+/g, "_")
      if (!model || !base) return
      const file = base + DATA_EXT
      if (useStore.getState().files.includes(file)) return toast(`${file} already exists`, "error")
      await platform()!.writeFile(file, JSON.stringify(createEmptyData(model.def), null, 2) + "\n")
      await get().refresh()
      await get().setDataFile(file)
      set({ tab: "data" })
    },

    async requestOp(op) {
      const { model, instances } = get()
      if (!model) return "Open a model first."
      const error = opError(model.def, op)
      if (error) return error
      const files: Preview["files"] = []
      for (const file of instances) {
        const data = await instanceData(file, model.def)
        if (data) files.push({ file, impact: migrateData(data, op).impact })
      }
      if (files.some((f) => hasImpact(f.impact))) set({ preview: { op, files } })
      else await apply(op)
      return null
    },

    confirmPreview() {
      const { preview } = get()
      if (preview) void apply(preview.op)
    },
    cancelPreview() {
      set({ preview: null })
    },

    async saveAll() {
      const { model, instances } = get()
      const p = platform()
      if (!model || !p) return
      try {
        if (model.dirty) {
          const text = serialize(model.def)
          await p.writeFile(model.file, text)
          set({ model: { ...model, saved: text, dirty: false } })
        }
        for (const f of instances) if (useStore.getState().docs[f]?.dirty) await useStore.getState().save(f)
        await get().refresh()
        toast("Saved the model and its data files")
      } catch (e) {
        toast(`Save failed: ${(e as Error).message}`, "error")
      }
    },
  }
})

