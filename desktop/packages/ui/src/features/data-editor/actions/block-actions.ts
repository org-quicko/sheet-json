import type { SheetData } from "@sheet-tools/core"
import { useStore } from "#stores/workspace"

export function blockNameError(sheet: SheetData, name: string, except?: number): string | null {
  const n = name.trim()
  if (!n) return "A block needs a name"
  if (sheet.blocks.some((b, i) => i !== except && b.name === n)) return `A block named “${n}” already exists in this sheet`
  return null
}

function defaultName(sheet: SheetData, kind: "table" | "list"): string {
  let n = sheet.blocks.filter((b) => b["@entity"] === kind).length + 1
  while (sheet.blocks.some((b) => b.name === `${kind}_${n}`)) n++
  return `${kind}_${n}`
}

/** Adds an empty table (one column) or list (no keys yet) to the selected sheet and opens it. Returns its index, or -1. */
export function addDataBlock(file: string, kind: "table" | "list", name?: string): number {
  const doc = useStore.getState().docs[file]
  const sheet = doc?.data?.sheets[doc.sel.sheet]
  if (!doc || !sheet) return -1
  const blockName = (name ?? defaultName(sheet, kind)).trim()
  const error = blockNameError(sheet, blockName)
  if (error) {
    useStore.getState().toast(error, "error")
    return -1
  }
  const at = sheet.blocks.length
  useStore.getState().mutateWorkbook(file, (w) => {
    const s = w.sheets[doc.sel.sheet]!
    s.blocks.push(kind === "table" ? { "@entity": "table", name: blockName, header: ["column_1"], rows: [] } : { "@entity": "list", name: blockName, items: [] })
  })
  useStore.getState().setSel(file, { block: at, r: 0, c: 0 })
  return at
}

/** Asks for a name, then adds the block. */
export function promptAddBlock(file: string, kind: "table" | "list") {
  const doc = useStore.getState().docs[file]
  const sheet = doc?.data?.sheets[doc.sel.sheet]
  if (!sheet) return
  useStore.getState().askPrompt({
    title: `New ${kind}`,
    label: `${kind === "table" ? "Table" : "List"} name`,
    initial: defaultName(sheet, kind),
    confirmLabel: "Create",
    onSubmit: (name) => void addDataBlock(file, kind, name),
  })
}

export function renameDataBlock(file: string, bi: number, name: string): boolean {
  const doc = useStore.getState().docs[file]
  const sheet = doc?.data?.sheets[doc.sel.sheet]
  const block = sheet?.blocks[bi]
  if (!doc || !sheet || !block || blockNameError(sheet, name, bi)) return false
  const from = block.name
  const to = name.trim()
  useStore.getState().mutateWorkbook(
    file,
    (w) => void (w.sheets[doc.sel.sheet]!.blocks[bi]!.name = to),
    (def) => {
      const bd = def.sheets.find((s) => s.name === sheet.name)?.blocks.find((b) => b.name === from)
      if (bd) bd.name = to
    },
  )
  return true
}

export function deleteDataBlock(file: string, bi: number) {
  const doc = useStore.getState().docs[file]
  const sheet = doc?.data?.sheets[doc.sel.sheet]
  if (!doc || !sheet?.blocks[bi]) return
  useStore.getState().mutateWorkbook(file, (w) => void w.sheets[doc.sel.sheet]!.blocks.splice(bi, 1))
  useStore.getState().setSel(file, { block: Math.max(0, Math.min(bi, sheet.blocks.length - 2)), r: 0, c: 0 })
}

/** Asks for a new name for a block. */
export function promptRenameBlock(file: string, bi: number) {
  const doc = useStore.getState().docs[file]
  const block = doc?.data?.sheets[doc.sel.sheet]?.blocks[bi]
  if (!block) return
  useStore.getState().askPrompt({
    title: "Rename block",
    label: "Block name",
    initial: block.name,
    confirmLabel: "Rename",
    onSubmit: (name) => {
      if (!renameDataBlock(file, bi, name)) useStore.getState().toast(`Could not rename to “${name}”: that name is empty or already used`, "error")
    },
  })
}
