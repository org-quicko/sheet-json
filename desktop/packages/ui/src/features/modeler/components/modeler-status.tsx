import { useModeler } from "#stores/modeler"
import { useStore } from "#stores/workspace"
import { formatKeys } from "#lib/utils"

/** Status bar of the workbench: the open file and whether anything is unsaved. */
export function ModelerStatus() {
  const view = useModeler((s) => s.view)
  const schema = useModeler((s) => s.schema)
  const dataFile = useModeler((s) => s.dataFile)
  const docs = useStore((s) => s.docs)
  const unsaved = (schema?.dirty ? 1 : 0) + Object.values(docs).filter((d) => d.standalone && d.dirty).length
  return (
    <>
      <span>{(view === "schema" ? schema?.file : dataFile) ?? "Nothing open"}</span>
      <span className="flex-1" />
      {unsaved > 0 && <span>{unsaved} unsaved · {formatKeys("$mod+s")} to save</span>}
    </>
  )
}
