import { useEffect, useRef } from "react"
import { FolderOpen, PencilRuler } from "lucide-react"
import { Logo } from "../../../app/logo"
import { Button, Kbd } from "#components/ui"
import { cn, isMac } from "#lib/utils"
import { usePlatform } from "#lib/platform"
import { useModeler } from "#stores/modeler"
import { useWelcome } from "#stores/welcome"
import { promptNewSchema } from "#features/modeler"
import { Stage } from "./stage"

/**
 * The Welcome screen: it takes over the whole window on a fresh start, so the workbench only appears once there is something to do.
 * A guide, not a gate: Esc or "Skip for now" leaves it, and the palette or Help menu brings it back.
 */
export function Welcome() {
  const platform = usePlatform()
  const dismiss = useWelcome((s) => s.dismiss)
  const hideOnStart = useWelcome((s) => s.hideOnStart)
  const setHideOnStart = useWelcome((s) => s.setHideOnStart)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => root.current?.focus(), [])
  const desktop = platform.kind === "desktop"

  const design = () => {
    dismiss()
    promptNewSchema()
  }
  const importWorkbook = () => useModeler.getState().showImport("workbook")

  return (
    <div
      ref={root}
      tabIndex={-1}
      className="relative flex min-h-0 flex-1 flex-col overflow-auto bg-background outline-none"
      onKeyDown={(e) => {
        if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).tagName === "INPUT") return
        if (e.key === "Escape") dismiss()
        else if (e.key === "n") design()
        else if (e.key === "i") importWorkbook()
      }}
    >
      <div aria-hidden className="pointer-events-none absolute -right-40 -top-40 size-[40rem] rounded-full bg-[#4caf50]/20 blur-[120px]" />
      <header className={cn("drag-region relative flex h-14 shrink-0 items-center justify-between px-8", desktop && isMac && "pl-24", desktop && !isMac && "pr-40")}>
        <span className="flex items-center gap-3 font-semibold">
          <span className="grid size-9 place-items-center rounded-xl border border-border bg-[#12151c] text-[#5cc261]">
            <Logo className="size-5" />
          </span>
          Sheet Tools
        </span>
        <Button variant="ghost" className="no-drag text-muted-foreground" onClick={dismiss}>
          Skip for now <Kbd>Esc</Kbd>
        </Button>
      </header>

      <main className="relative m-auto grid w-full max-w-7xl items-center gap-10 px-8 py-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <section>
          <span className="inline-block rounded-full border border-border bg-muted px-3 py-1 text-xs text-muted-foreground">sheet-json · an open format</span>
          <h1 className="mt-5 text-5xl font-bold leading-[1.02] tracking-tight xl:text-7xl">
            Spreadsheets,
            <br />
            as <span className="text-[#3d9a41] dark:text-[#5cc261]">schemas</span>
            <br />
            you can ship.
          </h1>
          <p className="mt-6 max-w-md text-lg text-muted-foreground">Design the shape once. Fill workbooks that can never drift. Plain JSON, keyboard first, ready for Claude and Codex.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button variant="default" className="h-11 bg-[#4caf50] text-[#04130a] hover:bg-[#43a047] rounded-xl px-5 text-[15px]" onClick={design}>
              <PencilRuler className="!size-4" /> Design your first schema <Kbd className="ml-1 border-transparent bg-black/15 text-[#04130a]">N</Kbd>
            </Button>
            <Button className="h-11 rounded-xl px-5 text-[15px]" onClick={importWorkbook}>
              <FolderOpen className="!size-4" /> Import a workbook <Kbd className="ml-1">I</Kbd>
            </Button>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Import opens .json files. Excel (.xlsx) import is coming soon.</p>
        </section>
        <section className="hidden lg:block">
          <Stage />
        </section>
      </main>

      <footer className="relative flex shrink-0 items-center justify-between px-8 py-4 text-xs text-muted-foreground">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={hideOnStart} onChange={(e) => setHideOnStart(e.target.checked)} />
          Don't show this when the app starts
        </label>
        <span>Hover the demo to pause it. Reopen this any time from the command palette.</span>
      </footer>
    </div>
  )
}
