import { CheckCircle2, XCircle } from "lucide-react"
import type { CellIssue, WorkbookData } from "@sheet-tools/core"
import { useStore } from "#stores/workspace"
import { Badge } from "#components/ui"

export function ProblemsPanel({ file, data, issues, schemaFile }: { file: string; data: WorkbookData; issues: CellIssue[]; schemaFile?: string }) {
  const setSel = useStore((s) => s.setSel)
  const requestFocus = useStore((s) => s.requestFocus)
  return (
    <div className="flex h-44 shrink-0 flex-col border-t border-border bg-surface">
      <div className="flex items-center gap-2 border-b border-border px-3 py-1.5 font-semibold">
        Problems <Badge tone={issues.length ? "destructive" : "success"}>{issues.length}</Badge>
        <span className="flex-1" />
        <span className="font-normal text-muted-foreground">{schemaFile ? `Validated against ${schemaFile}` : "No matching schema in this workspace"}</span>
      </div>
      <div className="flex-1 overflow-auto" role="list" aria-label="Problems">
        {issues.length === 0 && (
          <div className="flex items-center gap-2 p-3 text-success">
            <CheckCircle2 className="size-4" />
            {schemaFile ? "No problems found." : "Create or import a schema named “" + data.name + "” to validate this data."}
          </div>
        )}
        {issues.map((i, n) => (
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
      </div>
    </div>
  )
}
