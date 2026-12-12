import type { CellIssue, FieldType } from "@sheet-tools/core"
import type { Doc } from "#stores/workspace"

/**
 * How an instance of a model reaches the model. A data file bound to a model cannot change fields itself, so the grid hands
 * header edits, type changes and "edit field" to the model instead of changing the data's structure.
 */
export interface ModelBindings {
  addField(name: string): void
  renameField(from: string, to: string): void
  changeType(name: string, type: FieldType): void
  openField(name: string): void
}

/** Renders the data grid for a bound data file. The app supplies it, so the modeler and the data editor stay independent features. */
export type RenderGrid = (props: { doc: Doc; issues: CellIssue[]; bound: ModelBindings }) => React.ReactNode
