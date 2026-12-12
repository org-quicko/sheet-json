import { useEffect, useMemo, useState } from "react"
import { tinykeys } from "tinykeys"
import { AlertTriangle, Save, Copy, FileJson, FilePlus2, FileSpreadsheet, FolderOpen, FolderCog, Moon, PanelLeft, PanelRight, Pencil, Pin, Search, Sun, Trash2, X } from "lucide-react"
import { toDataFileName } from "@sheet-tools/core"
import { docTitle, isWorkspaceKey, useStore } from "#stores/workspace"
import { usePlatform } from "#lib/platform"
import { getCommands } from "./commands"
import { isUnpairedSchema, validateDoc, workbookFiles } from "#lib/workbook"
import { cn, DATA_EXT, extOf, fileKind, formatKeys, isMac, isTypingTarget, stripExt } from "#lib/utils"
import { Button, Kbd } from "#components/ui"
import { CommandPalette } from "./command-palette"
import { ShortcutsDialog } from "./shortcuts-dialog"
import { PromptDialog } from "#components/prompt-dialog"
import { StructurePanel } from "#features/structure"
import { DataEditor } from "#features/data-editor"
import { ProblemsPanel } from "#features/problems"
import { McpCard } from "#features/mcp"
import { ModelerView, ModelerStatus } from "#features/modeler"
import { useModeler } from "#stores/modeler"
import { ResizeHandle, usePanelWidth } from "#components/resizable"
import { ContextMenu, useContextMenu, type MenuItem } from "#components/context-menu"
import { InlineRename } from "#components/inline-rename"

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
    // tinykeys skips events from inputs by default; each command says for itself (`inInput`) whether it runs there.
    return tinykeys(window, map, { ignore: (e) => e.repeat || e.isComposing })
  }, [])
}

/** The File menu: open, save and workspace actions, as in VS Code. */
function FileMenu() {
  const { menu, open, close } = useContextMenu()
  const run = (id: string) => getCommands().find((c) => c.id === id)?.run()
  const enabled = (id: string) => getCommands().find((c) => c.id === id)?.enabled?.() ?? true
  return (
    <>
      <Button
        variant="ghost"
        className="no-drag px-2"
        aria-haspopup="menu"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          open({ preventDefault() {}, stopPropagation() {}, clientX: r.left, clientY: r.bottom + 4 } as unknown as React.MouseEvent, [
            { label: "Open schema…", icon: <FileJson />, run: () => void useModeler.getState().importFile("schema") },
            { label: "Open workbook…", icon: <FileSpreadsheet />, run: () => void useModeler.getState().importFile("workbook") },
            "separator",
            { label: "Save", icon: <Save />, keys: "$mod+s", disabled: !enabled("file.save"), run: () => run("file.save") },
            { label: "Save all", keys: "$mod+Alt+s", run: () => run("file.save-all") },
          ])
        }}
      >
        File
      </Button>
      <ContextMenu menu={menu} onClose={close} />
    </>
  )
}

function Titlebar() {
  const platform = usePlatform()
  const theme = useStore((s) => s.theme)
  const setTheme = useStore((s) => s.setTheme)
  const toggleSidebar = useStore((s) => s.toggleSidebar)
  const toggleStructure = useStore((s) => s.toggleStructure)
  const structure = useStore((s) => s.structure)
  const hasDataOpen = useStore((s) => (s.active ? !!s.docs[s.active]?.data : false))
  const setPalette = useStore((s) => s.setPalette)
  const inset = platform.kind === "desktop" && isMac
  const modeler = useModeler((s) => s.active)
  // Windows and Linux: the window buttons sit on the right of this bar, and follow the theme.
  const overlay = platform.kind === "desktop" && !isMac
  useEffect(() => {
    if (overlay) requestAnimationFrame(() => platform.setWindowTheme?.(document.documentElement.classList.contains("dark")))
  }, [overlay, platform, theme])
  return (
    <header className={cn("drag-region flex h-10 shrink-0 items-center gap-3 border-b border-border bg-surface px-3", inset && "pl-20", overlay && "pr-36")}>
      <Button variant="ghost" size="icon" className="no-drag" aria-label="Toggle sidebar" onClick={toggleSidebar}>
        <PanelLeft />
      </Button>
      <span className="w-28 font-semibold tracking-tight">Sheet Tools</span>
      <FileMenu />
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
      <Button variant="ghost" size="icon" className="no-drag" aria-label="Toggle theme" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
        {theme === "dark" ? <Sun /> : <Moon />}
      </Button>
      {hasDataOpen && !modeler && (
        <Button variant="ghost" size="icon" className="no-drag" aria-label="Toggle structure panel" aria-pressed={structure} title={`Toggle structure and schema (${formatKeys("$mod+Alt+b")})`} onClick={toggleStructure}>
          <PanelRight />
        </Button>
      )}
    </header>
  )
}

function Sidebar() {
  const platform = usePlatform()
  const files = useStore((s) => s.files)
  const docs = useStore((s) => s.docs)
  const active = useStore((s) => s.active)
  const openFile = useStore((s) => s.openFile)
  const renameFile = useStore((s) => s.renameFile)
  const duplicateFile = useStore((s) => s.duplicateFile)
  const deleteFile = useStore((s) => s.deleteFile)
  const newDataFromSchema = useStore((s) => s.newDataFromSchema)
  const exportSchema = useStore((s) => s.exportSchema)
  const { menu, open, close } = useContextMenu()
  const [renaming, setRenaming] = useState<string | null>(null)
  const workbooks = useMemo(() => workbookFiles(files), [files])
  const run = (id: string) => getCommands().find((c) => c.id === id)?.run()
  const ext = (f: string) => extOf(f) || DATA_EXT
  const taken = (f: string, typed: string) => {
    const name = stripExt(typed).replace(/[^A-Za-z0-9._-]+/g, "_") + ext(f)
    return name !== f && files.includes(name) ? `${name} already exists` : null
  }
  const remove = (f: string) => {
    if (window.confirm(`Delete ${f} from this workspace? This cannot be undone.`)) void deleteFile(f)
  }
  const fileMenu = (f: string): MenuItem[] => [
    { label: "Open", icon: <FolderOpen />, run: () => void openFile(f) },
    fileKind(f) === "schema"
      ? ({ label: "New data file from this schema", icon: <FilePlus2 />, run: () => void newDataFromSchema(f) } as MenuItem)
      : ({ label: "Export schema…", icon: <FileJson />, run: () => void openFile(f).then(() => exportSchema(f)) } as MenuItem),
    "separator",
    { label: "Rename", icon: <Pencil />, keys: "F2", run: () => setRenaming(f) },
    { label: "Duplicate", icon: <Copy />, run: () => void duplicateFile(f) },
    "separator",
    { label: "Delete", icon: <Trash2 />, keys: "Delete", danger: true, run: () => remove(f) },
  ]
  const row = (f: string) => (
    <div
      key={f}
      role="button"
      tabIndex={0}
      data-file={f}
      onClick={() => renaming !== f && void openFile(f)}
      onDoubleClick={() => setRenaming(f)}
      onContextMenu={(e) => open(e, fileMenu(f))}
      onKeyDown={(e) => {
        if (renaming) return
        if (e.key === "Enter") (e.preventDefault(), void openFile(f))
        else if (e.key === "F2") (e.preventDefault(), setRenaming(f))
        else if (e.key === "Delete") (e.preventDefault(), remove(f))
        else if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
          e.preventDefault()
          const r = e.currentTarget.getBoundingClientRect()
          open({ preventDefault() {}, stopPropagation() {}, clientX: r.left + 24, clientY: r.bottom } as unknown as React.MouseEvent, fileMenu(f))
        } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault()
          const all = [...(e.currentTarget.closest("aside")?.querySelectorAll<HTMLElement>("[data-file]") ?? [])]
          all[all.indexOf(e.currentTarget) + (e.key === "ArrowDown" ? 1 : -1)]?.focus()
        }
      }}
      className={cn("flex w-full cursor-default items-center gap-2 rounded px-2 py-1 text-left outline-none hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring", active === f && "bg-muted font-medium")}
    >
      <FileSpreadsheet className="size-3.5 shrink-0 text-muted-foreground" />
      {renaming === f ? (
        <>
          <InlineRename
            aria-label="File name"
            value={stripExt(f)}
            validate={(n) => taken(f, n)}
            onCommit={(n) => {
              setRenaming(null)
              void renameFile(f, n)
            }}
            onCancel={() => {
              setRenaming(null)
              document.querySelector<HTMLElement>(`[data-file="${CSS.escape(f)}"]`)?.focus()
            }}
          />
          <span className="shrink-0 text-[11px] text-muted-foreground">{ext(f)}</span>
        </>
      ) : (
        <span className={cn("truncate", isUnpairedSchema(f, files) && "italic text-muted-foreground")} title={isUnpairedSchema(f, files) ? "Schema only: opens as a new data file" : undefined}>
          {isUnpairedSchema(f, files) ? toDataFileName(f) : f}
        </span>
      )}
      {docs[f]?.dirty && !renaming && <span className="ml-auto size-1.5 shrink-0 rounded-full bg-ring" aria-label="Unsaved changes" />}
    </div>
  )
  const panel = usePanelWidth("explorer", 240, 160, 520)
  return (
    <aside className="group/explorer relative flex shrink-0 flex-col border-r border-border bg-surface" style={{ width: panel.width }} aria-label="Explorer">
      <ResizeHandle panel={panel} edge="right" label="Resize explorer" />
      <div className="flex items-center gap-1 px-3 py-2">
        <span className="flex-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Explorer</span>
        <span className="flex opacity-50 transition-opacity group-focus-within/explorer:opacity-100 group-hover/explorer:opacity-100">
          <Button variant="ghost" size="icon" className="size-6" aria-label="New data file" title={`New data file (${formatKeys("$mod+n")})`} onClick={() => run("file.new")}>
            <FilePlus2 />
          </Button>
          <Button variant="ghost" size="icon" className="size-6" aria-label="Open file" title={`Open file (${formatKeys("$mod+o")})`} onClick={() => run("file.open")}>
            <FolderOpen />
          </Button>
          {platform.chooseFolder && (
            <Button variant="ghost" size="icon" className="size-6" aria-label="Choose workspace folder" title="Choose workspace folder" onClick={async () => (await platform.chooseFolder!()) && (await useStore.getState().init(platform))}>
              <FolderCog />
            </Button>
          )}
        </span>
      </div>
      <div
        className="flex-1 overflow-auto px-2 pb-2"
        onContextMenu={(e) =>
          open(e, [
            { label: "New data file", icon: <FilePlus2 />, keys: "$mod+n", run: () => run("file.new") },
            { label: "Open file…", icon: <FolderOpen />, keys: "$mod+o", run: () => run("file.open") },
          ])
        }
      >
        {workbooks.map(row)}
        {workbooks.length === 0 && <p className="px-2 py-1 text-muted-foreground">No files yet.</p>}
      </div>
      <McpCard />
      <ContextMenu menu={menu} onClose={close} />
    </aside>
  )
}

/** The full path of a file: a workspace name joined to the workspace folder, or an opened file's own path. Null for files with no path yet. */
function absolutePath(key: string, location: string): string | null {
  if (key.startsWith("untitled://") || key.startsWith("fs://")) return null
  if (/^([A-Za-z]:)?[\\/]/.test(key)) return key
  if (!location) return null
  return location + (location.includes("\\") ? "\\" : "/") + key
}

const fileManagerName = /Win/i.test(typeof navigator === "undefined" ? "" : navigator.platform) ? "File Explorer" : isMac ? "Finder" : "File Manager"

/** Right-click menu of an editor tab, with the actions of VS Code's that apply here. */
function useTabMenu() {
  const platform = usePlatform()
  const { menu, open, close } = useContextMenu()
  const items = (t: string): MenuItem[] => {
    const s = useStore.getState()
    const i = s.tabs.indexOf(t)
    const unpinned = (files: string[]) => files.filter((f) => !s.pinned.includes(f))
    const full = absolutePath(t, s.location)
    const copy = async (text: string, what: string) => {
      await platform.copyText?.(text)
      s.toast(`${what} copied`)
    }
    return [
      { label: "Close", icon: <X />, keys: "$mod+w", run: () => s.requestClose(t) },
      { label: "Close Others", disabled: unpinned(s.tabs.filter((f) => f !== t)).length === 0, run: () => s.closeMany(unpinned(s.tabs.filter((f) => f !== t))) },
      { label: "Close to the Right", disabled: unpinned(s.tabs.slice(i + 1)).length === 0, run: () => s.closeMany(unpinned(s.tabs.slice(i + 1))) },
      { label: "Close Saved", disabled: unpinned(s.tabs.filter((f) => !s.docs[f]?.dirty)).length === 0, run: () => s.closeMany(unpinned(s.tabs.filter((f) => !s.docs[f]?.dirty))) },
      { label: "Close All", disabled: unpinned(s.tabs).length === 0, run: () => s.closeMany(unpinned(s.tabs)) },
      "separator",
      { label: "Copy Path", icon: <Copy />, disabled: !full, run: () => full && void copy(full, "Path") },
      { label: "Copy Relative Path", disabled: !full || !isWorkspaceKey(t), run: () => void copy(t, "Relative path") },
      "separator",
      ...(platform.revealFile ? ([{ label: `Reveal in ${fileManagerName}`, icon: <FolderOpen />, disabled: !full, run: () => void platform.revealFile!(t) }] as MenuItem[]) : []),
      {
        label: "Reveal in Explorer View",
        disabled: !isWorkspaceKey(t) || t.startsWith("untitled://"),
        run: () => {
          useStore.setState({ sidebar: true })
          setTimeout(() => document.querySelector<HTMLElement>(`[data-file="${CSS.escape(t)}"]`)?.focus(), 50)
        },
      },
      "separator",
      { label: s.pinned.includes(t) ? "Unpin" : "Pin", icon: <Pin />, run: () => s.togglePin(t) },
    ]
  }
  return { menu, close, openFor: (e: React.MouseEvent, t: string) => open(e, items(t)) }
}

function Tabs() {
  const tabs = useStore((s) => s.tabs)
  const docs = useStore((s) => s.docs)
  const active = useStore((s) => s.active)
  const pinned = useStore((s) => s.pinned)
  const requestClose = useStore((s) => s.requestClose)
  const { menu, close, openFor } = useTabMenu()
  if (!tabs.length) return null
  return (
    <div role="tablist" aria-label="Open editors" className="flex h-9 shrink-0 overflow-x-auto border-b border-border bg-surface">
      <ContextMenu menu={menu} onClose={close} />
      {tabs.map((t) => (
        <div
          key={t}
          role="tab"
          aria-selected={t === active}
          className={cn("group flex shrink-0 items-center gap-2 border-r border-border border-b-2 border-b-transparent px-3 text-muted-foreground", t === active && "border-b-ring bg-background text-foreground")}
          // Middle-click closes, like VS Code; pressing it must not start the browser's auto-scroll.
          onMouseDown={(e) => e.button === 1 && e.preventDefault()}
          onAuxClick={(e) => e.button === 1 && (e.preventDefault(), requestClose(t))}
          onContextMenu={(e) => (useStore.setState({ active: t }), openFor(e, t))}
        >
          <button className="py-2" title={t.startsWith("untitled://") ? undefined : t} onClick={() => useStore.setState({ active: t })}>
            {docTitle(t)}
            {docs[t]?.dirty && <span className="ml-1.5 inline-block size-1.5 rounded-full bg-ring align-middle" />}
          </button>
          {pinned.includes(t) ? (
            <button aria-label={`Unpin ${docTitle(t)}`} title="Unpin" className="rounded p-0.5 opacity-60 hover:bg-muted hover:opacity-100" onClick={() => useStore.getState().togglePin(t)}>
              <Pin className="size-3.5" />
            </button>
          ) : (
            <button aria-label={`Close ${docTitle(t)}`} className="rounded p-0.5 opacity-60 hover:bg-muted hover:opacity-100" onClick={() => requestClose(t)}>
              <X className="size-3.5" />
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

function DataDoc({ file }: { file: string }) {
  const doc = useStore((s) => s.docs[file])!
  const problems = useStore((s) => s.problems)
  const structure = useStore((s) => s.structure)
  const issues = useMemo(() => validateDoc(doc), [doc.data, doc.def])
  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <DataEditor doc={doc} issues={issues} />
        {problems && <ProblemsPanel file={file} data={doc.data!} issues={issues} />}
      </div>
      {structure && <StructurePanel doc={doc} />}
    </div>
  )
}

function Welcome() {
  const run = (id: string) => getCommands().find((c) => c.id === id)?.run()
  const rows: [string, string, string][] = [
    ["New data file", "file.new", "$mod+n"],
    ["Open a file from disk", "file.open", "$mod+o"],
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

function StatusBar({ modeler }: { modeler: boolean }) {
  const platform = usePlatform()
  const active = useStore((s) => s.active)
  const doc = useStore((s) => (s.active ? s.docs[s.active] : undefined))
  const toggleProblems = useStore((s) => s.toggleProblems)
  const setHelp = useStore((s) => s.setHelp)
  const issues = useMemo(() => validateDoc(doc ?? {}), [doc?.data, doc?.def])
  return (
    <footer className="flex h-6.5 shrink-0 items-center gap-4 border-t border-border bg-surface px-3 text-xs text-muted-foreground">
      {modeler ? (
        <ModelerStatus />
      ) : (
        <>
      <span>{active ? (active.startsWith("untitled://") ? docTitle(active) : active) : "No file open"}</span>
      {doc?.error && <span className="text-destructive">Cannot parse file</span>}
      {doc?.data && (
        <button onClick={toggleProblems} className={cn("flex items-center gap-1", issues.length ? "text-destructive" : "text-success")}>
          {issues.length ? <AlertTriangle className="size-3" /> : null}
          {issues.length ? `${issues.length} problems` : "Valid"}
        </button>
      )}
      <span className="flex-1" />
      {doc?.dirty && <span>Unsaved changes · {formatKeys("$mod+s")} to save</span>}
        </>
      )}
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
  const modeler = useModeler((s) => s.active)
  return (
    <div className="flex h-full flex-col bg-background text-foreground">
      <Titlebar />
      {modeler ? (
        <ModelerView renderGrid={(doc) => <DataEditor doc={doc} issues={[]} />} />
      ) : (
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
          ) : (
            <DataDoc key={active} file={active} />
          )}
        </main>
      </div>
      )}
      <StatusBar modeler={modeler} />
      <CommandPalette />
      <ShortcutsDialog />
      <PromptDialog />
      <Toasts />
    </div>
  )
}
