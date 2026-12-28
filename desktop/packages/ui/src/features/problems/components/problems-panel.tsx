import { CheckCircle2, XCircle } from "lucide-react"
import type { CellIssue, WorkbookData } from "@sheet-tools/core"
import { useStore } from "#stores/workspace"
import { Badge } from "#components/ui"

/** Rows in the panel: a workbook that does not fit its schema at all can have a problem in every cell. */
const SHOWN = 500

/** `schema`: the schema file the data is checked against, when it is not the file's own. */
export function ProblemsPanel({ file, data, issues, schema }: { file: string; data: WorkbookData; issues: CellIssue[]; schema?: string }) {
  const setSel = useStore((s) => s.setSel)
  const requestFocus = useStore((s) => s.requestFocus)
  // A problem about a whole block has no cell to mark, so it must not come after the rows that are shown.
  const rows = [...issues].sort((a, b) => Number(a.row >= 0) - Number(b.row >= 0))
  return (
    <div className="flex h-44 shrink-0 flex-col border-t border-border bg-surface">
      <div className="flex items-center gap-2 border-b border-border px-3 py-1.5 font-semibold">
        Problems <Badge tone={issues.length ? "destructive" : "success"}>{issues.length}</Badge>
        <span className="flex-1" />
        <span className="font-normal text-muted-foreground">Checked against {schema ?? "this file’s schema"}</span>
      </div>
      <div className="flex-1 overflow-auto" role="list" aria-label="Problems">
        {issues.length === 0 && (
          <div className="flex items-center gap-2 p-3 text-success">
            <CheckCircle2 className="size-4" />
            No problems found.
          </div>
        )}
        {rows.slice(0, SHOWN).map((i, n) => (
          <button
            key={n}
            role="listitem"
            className="flex w-full items-center gap-3 border-b border-border px-3 py-1.5 text-left hover:bg-muted"
            onClick={() => {
              const si = Math.max(0, data.sheets.findIndex((s) => s.name === i.sheet))
              const bi = Math.max(0, data.sheets[si]?.blocks.findIndex((b) => b.name === i.block) ?? 0)
              setSel(file, { sheet: si, block: bi, r: Math.max(0, i.row), c: Math.max(0, i.col) })
              requestFocus()
            }}
          >
            <XCircle className={i.severity === "error" ? "size-3.5 text-destructive" : "size-3.5 text-muted-foreground"} />
            <span className="w-80 truncate">{i.message}</span>
            <span className="font-mono text-xs text-muted-foreground">
              {i.sheet} › {i.block}
              {i.row >= 0 && ` · R${i.row + 1}${i.field ? ` · ${i.field}` : ""}`}
            </span>
          </button>
        ))}
        {issues.length > SHOWN && <p className="px-3 py-1.5 text-muted-foreground">The first {SHOWN} of {issues.length} problems. Every cell with a problem is marked in the grid.</p>}
      </div>
    </div>
  )
}
