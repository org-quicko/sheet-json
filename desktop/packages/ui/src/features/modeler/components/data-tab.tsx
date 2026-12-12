import { useEffect, useMemo, useState } from "react"
import { FilePlus2 } from "lucide-react"
import { useModeler } from "#stores/modeler"
import { useStore } from "#stores/workspace"
import { validateDoc } from "#lib/workbook"
import { Button, Select } from "#components/ui"
import type { ModelBindings, RenderGrid } from "#lib/model-bindings"
import { AddFieldDialog } from "./add-field-dialog"

const newInstance = () =>
  useStore.getState().askPrompt({
    title: "New workbook",
    label: "Workbook name (saved as <name>.data.json, bound to this model)",
    initial: "data_1",
    confirmLabel: "Create",
    onSubmit: (name) => void useModeler.getState().createInstance(name),
  })

/** The grid for the chosen data file, showing the selected block. Validated against the model; its fields are the model's. */
export function DataTab({ sheet, block, renderGrid }: { sheet: string; block: string; renderGrid: RenderGrid }) {
  const instances = useModeler((s) => s.instances)
  const dataFile = useModeler((s) => s.dataFile)
  const setDataFile = useModeler((s) => s.setDataFile)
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

  if (instances.length === 0)
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center text-muted-foreground">
        <p>No workbooks are bound to this model yet.</p>
        <Button variant="default" onClick={newInstance}>
          <FilePlus2 /> New workbook
        </Button>
      </div>
    )

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-border px-3 py-1.5">
        <span className="text-xs text-muted-foreground">Workbook</span>
        <Select aria-label="Workbook" value={dataFile ?? ""} onChange={(e) => void setDataFile(e.target.value || null)}>
          <option value="" disabled>
            Choose a workbook…
          </option>
          {instances.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </Select>
        <Button variant="ghost" size="sm" onClick={newInstance}>
          <FilePlus2 /> New
        </Button>
      </div>
      {doc?.data && inSync ? (
        <div key={doc.file} className="flex min-h-0 flex-1 flex-col">{renderGrid({ doc, issues, bound: bindings })}</div>
      ) : (
        <p className="m-auto text-muted-foreground">{doc ? (bi < 0 ? "This workbook has no data for this block yet." : "Loading…") : "Choose a workbook."}</p>
      )}
      <AddFieldDialog name={adding} sheet={sheet} block={block} onClose={() => setAdding(null)} />
    </div>
  )
}
