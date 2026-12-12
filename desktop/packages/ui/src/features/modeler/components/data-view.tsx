import { useStore } from "#stores/workspace"
import { useModeler } from "#stores/modeler"
import type { RenderGrid } from "#lib/render-grid"

/** The Data view: the grid of the open workbook, on its own. Nothing here knows about any schema. */
export function DataView({ renderGrid }: { renderGrid: RenderGrid }) {
  const dataFile = useModeler((s) => s.dataFile)
  const doc = useStore((s) => (dataFile ? s.docs[dataFile] : undefined))
  if (!doc?.data) return <p className="m-auto text-muted-foreground">Open a workbook in the Explorer.</p>
  return <div key={doc.file} className="flex min-h-0 flex-1 flex-col">{renderGrid(doc)}</div>
}
