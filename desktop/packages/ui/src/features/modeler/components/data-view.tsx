import { useStore } from "#stores/workspace"
import { useModeler } from "#stores/modeler"
import { useWelcome } from "#stores/welcome"
import type { RenderGrid } from "#lib/render-grid"
import { FileCheck, FileSpreadsheet, FolderOpen } from "lucide-react"
import { Button } from "#components/ui"
import { EmptyState } from "./empty-state"

/** The Data view: the grid of the open workbook, on its own. Nothing here knows about any schema. */
export function DataView({ renderGrid }: { renderGrid: RenderGrid }) {
  const dataFile = useModeler((s) => s.dataFile)
  const doc = useStore((s) => (dataFile ? s.docs[dataFile] : undefined))
  const showImport = useModeler((s) => s.showImport)
  if (!doc?.data)
    return (
      <EmptyState icon={<FileSpreadsheet />} title="No workbook open" hint="Pick one in the Explorer, or open a file. New workbooks are made from a schema: right-click it in the Schemas list.">
        <Button onClick={() => showImport("workbook")}>
          <FolderOpen /> Import workbook…
        </Button>
        {/* there is no workbook here, so there is nothing that a schema could check */}
        <Button disabled aria-describedby="check-needs-workbook">
          <FileCheck /> Import schema…
        </Button>
        <Button variant="ghost" onClick={() => useWelcome.getState().show()}>
          Welcome
        </Button>
        <p id="check-needs-workbook" className="w-full text-xs text-muted-foreground">
          Import or open a workbook first. Then you can import a schema to check it.
        </p>
      </EmptyState>
    )
  return <div key={doc.file} className="flex min-h-0 flex-1 flex-col">{renderGrid(doc)}</div>
}
