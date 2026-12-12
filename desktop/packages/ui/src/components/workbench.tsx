import { useEffect, useMemo } from "react"
import { tinykeys } from "tinykeys"
import { AlertTriangle, FileJson, FilePlus2, FileSpreadsheet, FolderOpen, Moon, PanelLeft, Search, Sun, Upload, X } from "lucide-react"
import { useStore } from "../lib/store"
import { usePlatform } from "../lib/platform"
import { getCommands } from "../lib/commands"
import { validateWithSchemas } from "../lib/grid"
import { cn, fileKind, formatKeys, isMac, isTypingTarget } from "../lib/utils"
import { Button, Kbd } from "./ui"
import { CommandPalette } from "./command-palette"
import { ShortcutsDialog } from "./shortcuts-dialog"
import { PromptDialog } from "./prompt-dialog"
import { SchemaEditor } from "./schema-editor"
import { DataEditor } from "./data-editor"
import { ProblemsPanel } from "./problems-panel"
import { McpCard } from "./mcp-card"

function useGlobalShortcuts() {
  useEffect(() => {
    const map: Record<string, (e: KeyboardEvent) => void> = {}
    for (const cmd of getCommands()) {
      for (const binding of [cmd.keys, ...(cmd.alt ?? [])]) {
        if (!binding) continue
        map[binding] = (e) => {
          if (!cmd.inInput && isTypingTarget(e.target)) return
          if (cmd.enabled && !cmd.enabled()) return
          e.preventDefault()
          void cmd.run()
        }
      }
    }
    return tinykeys(window, map)
  }, [])
}

function Titlebar() {
  const platform = usePlatform()
  const location = useStore((s) => s.location)
  const theme = useStore((s) => s.theme)
  const setTheme = useStore((s) => s.setTheme)
  const toggleSidebar = useStore((s) => s.toggleSidebar)
  const setPalette = useStore((s) => s.setPalette)
  const inset = platform.kind === "desktop" && isMac
  return (
    <header className={cn("drag-region flex h-10 shrink-0 items-center gap-3 border-b border-border bg-surface px-3", inset && "pl-20")}>
      <Button variant="ghost" size="icon" className="no-drag" aria-label="Toggle sidebar" onClick={toggleSidebar}>
        <PanelLeft />
      </Button>
      <span className="w-28 font-semibold tracking-tight">Sheet Tools</span>
      <div className="flex flex-1 justify-center">
        <button
          className="no-drag flex h-7 w-full max-w-md items-center justify-between rounded-md border border-input bg-background px-2.5 text-muted-foreground hover:bg-muted"
          onClick={() => setPalette("commands")}
        >
          <span className="flex items-center gap-2">
            <Search className="size-3.5" />
            Search files, blocks or run a command
          </span>
          <Kbd>{formatKeys("$mod+k")}</Kbd>
        </button>
      </div>
      <span className="hidden max-w-48 truncate text-muted-foreground lg:block" title={location}>
        {location}
      </span>
      <Button variant="ghost" size="icon" className="no-drag" aria-label="Toggle theme" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
        {theme === "dark" ? <Sun /> : <Moon />}
      </Button>
    </header>
  )
}

function Sidebar() {
  const platform = usePlatform()
  const files = useStore((s) => s.files)
  const docs = useStore((s) => s.docs)
  const active = useStore((s) => s.active)
  const openFile = useStore((s) => s.openFile)
  const schemas = files.filter((f) => fileKind(f) === "schema")
  const data = files.filter((f) => fileKind(f) === "data")
  const run = (id: string) => getCommands().find((c) => c.id === id)?.run()
  const Row = ({ f }: { f: string }) => (
    <button
      onClick={() => void openFile(f)}
      className={cn("flex w-full items-center gap-2 rounded px-2 py-1 text-left hover:bg-muted", active === f && "bg-muted font-medium")}
    >
      {fileKind(f) === "schema" ? <FileJson className="size-3.5 shrink-0 text-muted-foreground" /> : <FileSpreadsheet className="size-3.5 shrink-0 text-muted-foreground" />}
      <span className="truncate">{f}</span>
      {docs[f]?.dirty && <span className="ml-auto size-1.5 shrink-0 rounded-full bg-ring" aria-label="Unsaved changes" />}
    </button>
  )
  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-border bg-surface" aria-label="Explorer">
      <div className="flex items-center gap-1 px-3 py-2">
        <span className="flex-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Explorer</span>
        <Button variant="ghost" size="icon" className="size-6" aria-label="New schema" title={`New schema (${formatKeys("$mod+n")})`} onClick={() => run("file.new-schema")}>
          <FilePlus2 />
        </Button>
        <Button variant="ghost" size="icon" className="size-6" aria-label="Import file" title={`Import file (${formatKeys("$mod+o")})`} onClick={() => run("file.open")}>
          <Upload />
        </Button>
        {platform.chooseFolder && (
          <Button variant="ghost" size="icon" className="size-6" aria-label="Choose workspace folder" onClick={async () => (await platform.chooseFolder!()) && (await useStore.getState().init(platform))}>
            <FolderOpen />
          </Button>
        )}
      </div>
      <div className="flex-1 overflow-auto px-2 pb-2">
        <div className="px-2 py-1 text-[11px] font-semibold text-muted-foreground">SCHEMAS</div>
        {schemas.map((f) => (
          <Row key={f} f={f} />
        ))}
        {schemas.length === 0 && <p className="px-2 py-1 text-muted-foreground">No schemas yet.</p>}
        <div className="px-2 pb-1 pt-3 text-[11px] font-semibold text-muted-foreground">DATA</div>
        {data.map((f) => (
          <Row key={f} f={f} />
        ))}
        {data.length === 0 && <p className="px-2 py-1 text-muted-foreground">No data files yet.</p>}
      </div>
      <McpCard />
    </aside>
  )
}

function Tabs() {
  const tabs = useStore((s) => s.tabs)
  const docs = useStore((s) => s.docs)
  const active = useStore((s) => s.active)
  const closeTab = useStore((s) => s.closeTab)
  if (!tabs.length) return null
  return (
    <div role="tablist" className="flex h-9 shrink-0 overflow-x-auto border-b border-border bg-surface">
      {tabs.map((t) => (
        <div
          key={t}
          role="tab"
          aria-selected={t === active}
          className={cn("group flex shrink-0 items-center gap-2 border-r border-border border-b-2 border-b-transparent px-3 text-muted-foreground", t === active && "border-b-ring bg-background text-foreground")}
        >
          <button className="py-2" onClick={() => useStore.setState({ active: t })}>
            {t}
            {docs[t]?.dirty && <span className="ml-1.5 inline-block size-1.5 rounded-full bg-ring align-middle" />}
          </button>
          <button aria-label={`Close ${t}`} className="rounded p-0.5 opacity-60 hover:bg-muted hover:opacity-100" onClick={() => closeTab(t)}>
            <X className="size-3.5" />
          </button>
        </div>
      ))}
    </div>
  )
}

function DataDoc({ file }: { file: string }) {
  const doc = useStore((s) => s.docs[file])!
  const schemas = useStore((s) => s.schemas)
  const problems = useStore((s) => s.problems)
  const result = useMemo(() => validateWithSchemas(doc.data!, schemas), [doc.data, schemas])
  return (
    <>
      <DataEditor doc={doc} issues={result.issues} schemaFile={result.schemaFile} />
      {problems && <ProblemsPanel file={file} data={doc.data!} issues={result.issues} schemaFile={result.schemaFile} />}
    </>
  )
}

function Welcome() {
  const run = (id: string) => getCommands().find((c) => c.id === id)?.run()
  const rows: [string, string, string][] = [
    ["New schema", "file.new-schema", "$mod+n"],
    ["Import a file from disk", "file.open", "$mod+o"],
    ["Command palette", "palette", "$mod+k"],
    ["Go to file or block", "goto", "$mod+p"],
    ["Keyboard shortcuts", "help", "?"],
  ]
  return (
    <div className="m-auto flex w-80 flex-col gap-1">
      <h1 className="mb-2 text-lg font-semibold">Sheet Tools</h1>
      {rows.map(([label, id, keys]) => (
        <button key={id} onClick={() => run(id)} className="flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-muted">
          {label}
          <Kbd>{formatKeys(keys)}</Kbd>
        </button>
      ))}
    </div>
  )
}

function StatusBar() {
  const platform = usePlatform()
  const active = useStore((s) => s.active)
  const doc = useStore((s) => (s.active ? s.docs[s.active] : undefined))
  const schemas = useStore((s) => s.schemas)
  const toggleProblems = useStore((s) => s.toggleProblems)
  const setHelp = useStore((s) => s.setHelp)
  const result = useMemo(() => (doc?.data ? validateWithSchemas(doc.data, schemas) : null), [doc?.data, schemas])
  return (
    <footer className="flex h-6.5 shrink-0 items-center gap-4 border-t border-border bg-surface px-3 text-xs text-muted-foreground">
      <span>{active ?? "No file open"}</span>
      {doc?.error && <span className="text-destructive">Cannot parse file</span>}
      {result && (
        <button onClick={toggleProblems} className={cn("flex items-center gap-1", result.issues.length ? "text-destructive" : "text-success")}>
          {result.issues.length ? <AlertTriangle className="size-3" /> : null}
          {result.issues.length ? `${result.issues.length} problems` : result.schemaFile ? "Valid" : "No schema"}
        </button>
      )}
      <span className="flex-1" />
      {doc?.dirty && <span>Unsaved changes · {formatKeys("$mod+s")} to save</span>}
      <span>{platform.kind === "desktop" ? "Desktop" : "Web"}</span>
      <button className="flex items-center gap-1.5 hover:text-foreground" onClick={() => setHelp(true)}>
        Shortcuts <Kbd>?</Kbd>
      </button>
    </footer>
  )
}

function Toasts() {
  const toasts = useStore((s) => s.toasts)
  return (
    <div className="pointer-events-none fixed bottom-9 right-4 z-[60] flex flex-col gap-2" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={cn("rounded-md border border-border bg-background px-3 py-2 shadow-lg", t.tone === "error" && "border-destructive text-destructive")}>
          {t.message}
        </div>
      ))}
    </div>
  )
}

export function Workbench() {
  useGlobalShortcuts()
  const active = useStore((s) => s.active)
  const doc = useStore((s) => (s.active ? s.docs[s.active] : undefined))
  const sidebar = useStore((s) => s.sidebar)
  return (
    <div className="flex h-full flex-col bg-background text-foreground">
      <Titlebar />
      <div className="flex min-h-0 flex-1">
        {sidebar && <Sidebar />}
        <main className="flex min-w-0 flex-1 flex-col">
          <Tabs />
          {!active || !doc ? (
            <Welcome />
          ) : doc.error ? (
            <div className="m-auto max-w-lg p-6 text-center">
              <p className="mb-2 font-semibold text-destructive">{active} could not be opened</p>
              <p className="text-muted-foreground">{doc.error}</p>
            </div>
          ) : doc.kind === "schema" ? (
            <SchemaEditor key={active} doc={doc} />
          ) : (
            <DataDoc key={active} file={active} />
          )}
        </main>
      </div>
      <StatusBar />
      <CommandPalette />
      <ShortcutsDialog />
      <PromptDialog />
      <Toasts />
    </div>
  )
}
