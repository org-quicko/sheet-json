import { useEffect, useRef } from "react"
import { FolderOpen, PencilRuler } from "lucide-react"
import { Logo } from "../../../app/logo"
import { Button, Kbd } from "#components/ui"
import { useModeler } from "#stores/modeler"
import { useWelcome } from "#stores/welcome"
import { promptNewSchema } from "#features/modeler"
import { Carousel } from "./carousel"

/** The Welcome screen: a short tour and two ways to begin. It is a guide only: Esc or "Skip for now" leaves it, and it can be reopened from the palette or Help menu. */
export function Welcome() {
  const dismiss = useWelcome((s) => s.dismiss)
  const hideOnStart = useWelcome((s) => s.hideOnStart)
  const setHideOnStart = useWelcome((s) => s.setHideOnStart)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => root.current?.focus(), [])

  const design = () => {
    dismiss()
    promptNewSchema()
  }
  const importWorkbook = () => void useModeler.getState().importFile("workbook")

  return (
    <div
      ref={root}
      tabIndex={-1}
      className="flex min-h-0 flex-1 overflow-auto outline-none"
      onKeyDown={(e) => {
        if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).tagName === "INPUT") return
        if (e.key === "Escape") dismiss()
        else if (e.key === "n") design()
        else if (e.key === "i") importWorkbook()
      }}
    >
      <div className="m-auto flex w-full max-w-2xl flex-col items-center gap-8 p-8">
        <header className="flex flex-col items-center gap-3 text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-[#4caf50] text-white dark:bg-[#12151c] dark:text-[#5cc261] dark:ring-1 dark:ring-border">
            <Logo className="size-8" />
          </span>
          <h1 className="text-2xl font-semibold tracking-tight">Welcome to Sheet Tools</h1>
          <p className="max-w-md text-muted-foreground">Design the shape of a workbook as a sheet-json schema, then fill workbooks from it. Pick a way to begin, or look around first.</p>
        </header>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button variant="default" className="h-9 px-4" onClick={design}>
            <PencilRuler /> Design your first schema <Kbd className="ml-1 border-transparent bg-primary-foreground/20 text-primary-foreground">N</Kbd>
          </Button>
          <Button className="h-9 px-4" onClick={importWorkbook}>
            <FolderOpen /> Import a workbook <Kbd className="ml-1">I</Kbd>
          </Button>
        </div>
        <p className="-mt-5 text-xs text-muted-foreground">Import opens .json files. Excel (.xlsx) import is coming soon.</p>

        <Carousel />

        <footer className="flex w-full items-center justify-between border-t border-border pt-4 text-xs text-muted-foreground">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={hideOnStart} onChange={(e) => setHideOnStart(e.target.checked)} />
            Don't show this when the app starts
          </label>
          <Button variant="ghost" onClick={dismiss}>
            Skip for now <Kbd>Esc</Kbd>
          </Button>
        </footer>
      </div>
    </div>
  )
}
