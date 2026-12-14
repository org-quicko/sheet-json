import { FileJson, FileSpreadsheet } from "lucide-react"
import { useModeler } from "#stores/modeler"
import { cn } from "#lib/utils"

/** The first level of the side nav: one icon per kind of file. The Explorer (second level) lists the files of the chosen kind. */
export function NavRail() {
  const nav = useModeler((s) => s.nav)
  const navOpen = useModeler((s) => s.navOpen)
  const showNav = useModeler((s) => s.showNav)
  const item = (id: "schema" | "data", label: string, icon: React.ReactNode) => {
    const active = navOpen && nav === id
    return (
      <button
        type="button"
        aria-label={label}
        aria-pressed={active}
        title={label}
        onClick={() => showNav(id)}
        className={cn(
          "relative flex size-10 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring [&_svg]:size-5",
          active && "bg-muted text-foreground",
        )}
      >
        {active && <span className="absolute -left-1.5 top-2 h-6 w-0.5 rounded-full bg-ring" />}
        {icon}
      </button>
    )
  }
  return (
    <nav aria-label="Side nav" className="flex w-12 shrink-0 flex-col items-center gap-1 border-r border-border bg-surface py-2">
      {item("schema", "Schemas", <FileJson />)}
      {item("data", "Workbooks", <FileSpreadsheet />)}
    </nav>
  )
}
