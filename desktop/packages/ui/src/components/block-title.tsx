import { List, Table2 } from "lucide-react"

/** The header title shared by the Schema and Data views. Where you are is shown by the Explorer, so it is only the block's icon and name. */
export function BlockTitle({ name, kind }: { name: string; kind: "table" | "list" }) {
  const Icon = kind === "list" ? List : Table2
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <h2 className="truncate text-base font-semibold">{name}</h2>
    </div>
  )
}
