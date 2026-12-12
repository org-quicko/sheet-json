import type { Doc } from "#stores/workspace"

/** Renders the data grid for a workbook. The app supplies it, so the workbench and the data editor stay independent features. */
export type RenderGrid = (doc: Doc) => React.ReactNode
