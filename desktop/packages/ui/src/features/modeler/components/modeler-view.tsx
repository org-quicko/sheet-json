import { useEffect } from "react"
import { useModeler } from "#stores/modeler"
import type { RenderGrid } from "#lib/render-grid"
import { DataView } from "./data-view"
import { Explorer } from "./explorer"
import { NavRail } from "./nav-rail"
import { SchemaView } from "./schema-view"

/** The workbench: the icon rail and the Explorer on the left, then the Schema view (when a schema is open) or the Data view (when a workbook is). */
export function ModelerView({ renderGrid, footer }: { renderGrid: RenderGrid; footer?: React.ReactNode }) {
  const view = useModeler((s) => s.view)
  const navOpen = useModeler((s) => s.navOpen)
  useEffect(() => void useModeler.getState().refresh(), [])
  return (
    <div className="flex min-h-0 flex-1">
      <NavRail />
      {navOpen && <Explorer footer={footer} />}
      <main className="flex min-w-0 flex-1 flex-col">{view === "schema" ? <SchemaView /> : <DataView renderGrid={renderGrid} />}</main>
    </div>
  )
}
