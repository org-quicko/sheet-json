import { useStore } from "#stores/workspace"

export function dataSheetNameError(data: { sheets: { name: string }[] }, name: string, except?: number): string | null {
  const n = name.trim()
  if (!n) return "A sheet needs a name"
  if (data.sheets.some((s, i) => i !== except && s.name === n)) return `A sheet named “${n}” already exists`
  return null
}

export function addDataSheet(file: string): number {
  const doc = useStore.getState().docs[file]
  if (!doc?.data) return -1
  let n = doc.data.sheets.length + 1
  while (doc.data.sheets.some((s) => s.name === `sheet_${n}`)) n++
  useStore.getState().mutateWorkbook(file, (w) => void w.sheets.push({ "@entity": "sheet", name: `sheet_${n}`, blocks: [] }))
  const idx = doc.data.sheets.length
  useStore.getState().setSel(file, { sheet: idx, block: 0, r: 0, c: 0 })
  return idx
}

export function renameDataSheet(file: string, si: number, name: string): boolean {
  const doc = useStore.getState().docs[file]
  if (!doc?.data || dataSheetNameError(doc.data, name, si)) return false
  const from = doc.data.sheets[si]!.name
  const to = name.trim()
  useStore.getState().mutateWorkbook(
    file,
    (w) => void (w.sheets[si]!.name = to),
    (def) => {
      const sd = def.sheets.find((x) => x.name === from)
      if (sd) sd.name = to
    },
  )
  return true
}

export function deleteDataSheet(file: string, si: number) {
  const doc = useStore.getState().docs[file]
  if (!doc?.data || doc.data.sheets.length < 2) return useStore.getState().toast("A workbook needs at least one sheet", "error")
  useStore.getState().mutateWorkbook(file, (w) => void w.sheets.splice(si, 1))
  useStore.getState().setSel(file, { sheet: Math.max(0, Math.min(si, doc.data.sheets.length - 2)), block: 0, r: 0, c: 0 })
}

export function duplicateDataSheet(file: string, si: number) {
  const doc = useStore.getState().docs[file]
  const src = doc?.data?.sheets[si]
  if (!doc?.data || !src) return
  let name = `${src.name}_copy`
  for (let i = 2; doc.data.sheets.some((s) => s.name === name); i++) name = `${src.name}_copy${i}`
  useStore.getState().mutateWorkbook(
    file,
    (w) => void w.sheets.splice(si + 1, 0, { ...structuredClone(src), name }),
    // The copy keeps the rules of the sheet it came from.
    (def) => {
      const sd = def.sheets.find((x) => x.name === src.name)
      if (sd) def.sheets.splice(def.sheets.indexOf(sd) + 1, 0, { ...structuredClone(sd), name })
    },
  )
  useStore.getState().setSel(file, { sheet: si + 1, block: 0, r: 0, c: 0 })
}

