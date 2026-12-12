import { ChevronRight, List, Table2 } from "lucide-react"

/** The header trail shared by the Schema and Data views: file › sheet › block. */
export function BlockBreadcrumb({ file, sheet, block, kind }: { file: string; sheet: string; block: string; kind: "table" | "list" }) {
  const Icon = kind === "list" ? List : Table2
  return (
    <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5">
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span className="truncate text-muted-foreground">{file}</span>
      <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="truncate text-muted-foreground">{sheet}</span>
      <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
      <h2 className="truncate text-base font-semibold">{block}</h2>
    </nav>
  )
}
