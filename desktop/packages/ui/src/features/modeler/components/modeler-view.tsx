import { useEffect } from "react"
import { useModeler } from "#stores/modeler"
import type { RenderGrid } from "#lib/model-bindings"
import { BlockView } from "./block-view"
import { ChangePreviewDialog } from "./change-preview-dialog"
import { ModelTree } from "./model-tree"

/** The data modeler workbench: the model tree on the left, the selected block with its Structure and Data tabs beside it. */
export function ModelerView({ renderGrid }: { renderGrid: RenderGrid }) {
  useEffect(() => void useModeler.getState().refresh(), [])
  return (
    <div className="flex min-h-0 flex-1">
      <ModelTree />
      <main className="flex min-w-0 flex-1 flex-col">
        <BlockView renderGrid={renderGrid} />
      </main>
      <ChangePreviewDialog />
    </div>
  )
}
