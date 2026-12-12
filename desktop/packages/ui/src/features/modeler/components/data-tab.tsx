import { useEffect, useMemo, useState } from "react"
import { useModeler } from "#stores/modeler"
import { useStore } from "#stores/workspace"
import { validateDoc } from "#lib/workbook"
import type { ModelBindings, RenderGrid } from "#lib/model-bindings"
import { AddFieldDialog } from "./add-field-dialog"

/** The grid for the chosen data file, showing the selected block. Validated against the model; its fields are the model's. */
export function DataTab({ sheet, block, renderGrid }: { sheet: string; block: string; renderGrid: RenderGrid }) {
  const dataFile = useModeler((s) => s.dataFile)
  const doc = useStore((s) => (dataFile ? s.docs[dataFile] : undefined))
  const [adding, setAdding] = useState<string | null>(null)
  const issues = useMemo(() => (doc ? validateDoc(doc) : []), [doc?.data, doc?.def])
  const si = doc?.data?.sheets.findIndex((s) => s.name === sheet) ?? -1
  const bi = si >= 0 ? doc!.data!.sheets[si]!.blocks.findIndex((b) => b.name === block) : -1
  const inSync = !!doc && doc.sel.sheet === si && doc.sel.block === bi

  // The grid shows the block the model tree has selected.
  useEffect(() => {
    if (doc && si >= 0 && bi >= 0 && !inSync) useStore.getState().setSel(doc.file, { sheet: si, block: bi, r: 0, c: 0 })
  }, [doc?.file, si, bi, inSync])

  const bindings: ModelBindings = {
    addField: (name) => setAdding(name),
    renameField: (from, to) => void useModeler.getState().requestOp({ t: "updateField", sheet, block, field: from, patch: { name: to } }).then((e) => e && useStore.getState().toast(e, "error")),
    changeType: (name, type) => void useModeler.getState().requestOp({ t: "updateField", sheet, block, field: name, patch: { type } }),
    openField: (name) => useModeler.getState().openField(name),
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {doc?.data && inSync ? (
        <div key={doc.file} className="flex min-h-0 flex-1 flex-col">{renderGrid({ doc, issues, bound: bindings })}</div>
      ) : (
        <p className="m-auto text-muted-foreground">{doc ? (bi < 0 ? "This workbook has no data for this block yet." : "Loading…") : "Choose a workbook."}</p>
      )}
      <AddFieldDialog name={adding} sheet={sheet} block={block} onClose={() => setAdding(null)} />
    </div>
  )
}
