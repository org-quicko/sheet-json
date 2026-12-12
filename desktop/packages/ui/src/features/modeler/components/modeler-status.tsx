import { useMemo } from "react"
import { useModeler } from "#stores/modeler"
import { useStore } from "#stores/workspace"
import { validateDoc } from "#lib/workbook"
import { formatKeys } from "#lib/utils"

/** Status bar of the modeler: the model, how many data files are bound, and whether anything is unsaved. */
export function ModelerStatus() {
  const model = useModeler((s) => s.model)
  const instances = useModeler((s) => s.instances)
  const docs = useStore((s) => s.docs)
  const dirtyFiles = instances.filter((f) => docs[f]?.dirty)
  const problems = useMemo(() => instances.reduce((n, f) => n + (docs[f]?.data ? validateDoc(docs[f]!).length : 0), 0), [instances, docs])
  const unsaved = (model?.dirty ? 1 : 0) + dirtyFiles.length
  return (
    <>
      <span>{model ? model.file : "No model open"}</span>
      <span>{instances.length} {instances.length === 1 ? "workbook" : "workbooks"} bound</span>
      {problems > 0 && <span className="text-destructive">{problems} problems across workbooks</span>}
      <span className="flex-1" />
      {unsaved > 0 && <span>{unsaved} unsaved · {formatKeys("$mod+s")} to save all</span>}
    </>
  )
}
