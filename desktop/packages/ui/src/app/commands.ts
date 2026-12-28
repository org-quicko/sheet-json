import { useStore } from "#stores/workspace"
import { openWorkbook, useModeler } from "#stores/modeler"
import { stripExt } from "#lib/utils"
import { activeDoc } from "#stores/workspace"
import { jumpToProblem } from "#lib/problems"
import { promptNewSchema } from "#features/modeler"
import { useWelcome } from "#stores/welcome"
import { setZoom, zoomBy } from "#lib/zoom"
import { addDataSheet, addRow, copyCell, deleteDataBlock, fillCellDown, pasteCells, promptAddBlock, promptRenameBlock, removeRows, selectedRect } from "#features/data-editor"

export interface Command {
  id: string
  group: string
  label: string
  /** tinykeys binding, e.g. "$mod+Shift+P" */
  keys?: string
  /** Extra bindings that run the same command. */
  alt?: string[]
  /** Runs even when an input has focus (for modifier chords). Default false. */
  inInput?: boolean
  /** Hide from palette (still bound to keys). */
  hidden?: boolean
  enabled?: () => boolean
  run: () => void | Promise<void>
}

const st = () => useStore.getState()

/** Blurs the focused field so a pending edit is committed before the action runs. */
function commitThen(fn: () => void | Promise<void>) {
  ;(document.activeElement as HTMLElement | null)?.blur?.()
  return new Promise<void>((resolve) => setTimeout(() => resolve(fn()), 0))
}
/** The file on screen: in the modeler, the schema or the workbook of the view that shows. */
const currentFile = () => {
  const m = useModeler.getState()
  return m.active ? (m.view === "schema" ? m.schema?.file : m.dataFile) : st().active
}
const isData = () => !!activeDoc()?.data

export function getCommands(): Command[] {
  return [
    { id: "palette", group: "General", label: "Command palette", keys: "$mod+Shift+p", alt: ["$mod+k"], inInput: true, run: () => st().setPalette("commands") },
    { id: "goto", group: "General", label: "Go to file or block…", keys: "$mod+p", inInput: true, run: () => st().setPalette("goto") },
    { id: "welcome", group: "General", label: "Welcome", run: () => useWelcome.getState().show() },
    { id: "help", group: "General", label: "Keyboard shortcuts", keys: "?", alt: ["Shift+?"], run: () => st().setHelp(true) },

    { id: "file.new", group: "File", label: "New data file", keys: "$mod+n", inInput: true, run: () => (useModeler.getState().active ? promptNewSchema() : st().newData()) },
    {
      id: "file.import-schema",
      group: "File",
      label: "New data file from schema…",
      inInput: true,
      run: () => st().importSchema(),
    },
    {
      id: "file.export-schema",
      group: "File",
      label: "Export schema…",
      inInput: true,
      enabled: () => (useModeler.getState().active ? !!useModeler.getState().schema : isData()),
      run: () => (useModeler.getState().active ? useModeler.getState().exportSchema() : st().exportSchema(st().active!)),
    },
    { id: "file.check-schema", group: "File", label: "Apply schema…", enabled: () => !!openWorkbook(), run: () => useModeler.getState().showImport("schema", true) },
    { id: "file.uncheck-schema", group: "File", label: "Remove schema", enabled: () => !!openWorkbook()?.checkedBy, run: () => useModeler.getState().stopCheck() },
    { id: "file.import", group: "File", label: "Import from file, pasted text or URL…", enabled: () => useModeler.getState().active, run: () => useModeler.getState().showImport() },
    { id: "file.open", group: "File", label: "Open file…", keys: "$mod+o", inInput: true, run: () => (useModeler.getState().active ? void useModeler.getState().importFile() : st().openFromDisk()) },
    { id: "file.save", group: "File", label: "Save", keys: "$mod+s", inInput: true, enabled: () => useModeler.getState().active || !!activeDoc(), run: () => commitThen(() => (useModeler.getState().active ? useModeler.getState().saveAll() : st().save())) },
    { id: "file.save-as", group: "File", label: "Save as…", keys: "$mod+Shift+s", inInput: true, enabled: () => (useModeler.getState().active ? !!useModeler.getState().schema || !!useModeler.getState().dataFile : !!activeDoc()), run: () => commitThen(async () => void (useModeler.getState().active ? await useModeler.getState().saveAs() : await st().saveAs())) },
    { id: "file.save-all", group: "File", label: "Save all", keys: "$mod+Alt+s", inInput: true, run: () => commitThen(() => (useModeler.getState().active ? useModeler.getState().saveAll() : st().saveAll())) },
    { id: "file.export", group: "File", label: "Export a copy…", keys: "$mod+Shift+e", inInput: true, enabled: () => !!activeDoc(), run: () => st().exportActive() },
    {
      id: "file.close",
      group: "File",
      label: "Close tab",
      keys: "$mod+Alt+w",
      alt: ["$mod+w"],
      inInput: true,
      enabled: () => !!activeDoc(),
      run: () => {
        const a = st().active
        if (a) st().requestClose(a)
      },
    },
    { id: "file.close-others", group: "File", label: "Close other tabs", enabled: () => st().tabs.length > 1, run: () => st().closeMany(st().tabs.filter((t) => t !== st().active && !st().pinned.includes(t))) },
    { id: "file.close-saved", group: "File", label: "Close saved tabs", run: () => st().closeMany(st().tabs.filter((t) => !st().docs[t]?.dirty && !st().pinned.includes(t))) },
    { id: "file.close-all", group: "File", label: "Close all tabs", enabled: () => st().tabs.length > 0, run: () => st().closeMany(st().tabs.filter((t) => !st().pinned.includes(t))) },
    { id: "file.pin", group: "File", label: "Pin or unpin tab", enabled: () => !!activeDoc(), run: () => st().togglePin(st().active!) },
    {
      id: "file.delete",
      group: "File",
      label: "Delete current file",
      enabled: () => !!currentFile(),
      run: () => {
        const a = currentFile()
        // the modeler asks by itself, and leaves the schema of the same name alone
        if (a && useModeler.getState().active) return useModeler.getState().remove(a)
        if (a && window.confirm(`Delete ${a} from this workspace? This cannot be undone.`)) void st().deleteFile(a)
      },
    },

    {
      id: "file.rename",
      group: "File",
      label: "Rename current file…",
      enabled: () => !!currentFile(),
      run: () => {
        const a = currentFile()
        if (!a) return
        st().askPrompt({
          title: "Rename file",
          label: "New name (the extension is kept)",
          initial: stripExt(a),
          confirmLabel: "Rename",
          onSubmit: (v) => void (useModeler.getState().active ? useModeler.getState().rename(a, v) : st().renameFile(a, v)),
        })
      },
    },

    { id: "edit.undo", group: "Edit", label: "Undo", keys: "$mod+z", enabled: () => !!activeDoc(), run: () => st().undo() },
    { id: "edit.redo", group: "Edit", label: "Redo", keys: "$mod+Shift+z", alt: ["$mod+y"], enabled: () => !!activeDoc(), run: () => st().redo() },

    {
      id: "mcp.copy-code",
      group: "MCP",
      label: "Copy Claude Code connect command",
      enabled: () => !!st().platform?.mcp,
      run: async () => {
        const p = st().platform
        const status = await p?.mcp?.status()
        if (!p || !status) return
        if (!status.running) return st().toast("Start the MCP server first", "error")
        await p.copyText?.(status.claudeCodeCommand)
        st().toast("Claude Code command copied")
      },
    },
    {
      id: "mcp.copy-codex",
      group: "MCP",
      label: "Copy Codex config",
      enabled: () => !!st().platform?.mcp,
      run: async () => {
        const p = st().platform
        const status = await p?.mcp?.status()
        if (!p || !status) return
        if (!status.running) return st().toast("Start the MCP server first", "error")
        await p.copyText?.(status.codexConfig)
        st().toast("Codex config copied. Paste it into ~/.codex/config.toml")
      },
    },
    {
      id: "mcp.copy-desktop",
      group: "MCP",
      label: "Copy Claude Desktop config",
      enabled: () => !!st().platform?.mcp,
      run: async () => {
        const p = st().platform
        const status = await p?.mcp?.status()
        if (!p || !status) return
        if (!status.running) return st().toast("Start the MCP server first", "error")
        await p.copyText?.(status.claudeDesktopConfig)
        st().toast("Claude Desktop config copied")
      },
    },
    { id: "view.structure", group: "View", label: "Toggle structure panel", keys: "$mod+Alt+b", inInput: true, run: () => st().toggleStructure() },
    { id: "view.sidebar", group: "View", label: "Toggle sidebar", keys: "$mod+b", inInput: true, run: () => (useModeler.getState().active ? useModeler.getState().showNav(useModeler.getState().nav) : st().toggleSidebar()) },
    { id: "view.problems", group: "View", label: "Toggle problems panel", keys: "$mod+j", inInput: true, run: () => st().toggleProblems() },
    { id: "view.next-tab", group: "View", label: "Next tab", keys: "$mod+Alt+ArrowRight", inInput: true, run: () => st().cycleTab(1) },
    { id: "view.prev-tab", group: "View", label: "Previous tab", keys: "$mod+Alt+ArrowLeft", inInput: true, run: () => st().cycleTab(-1) },
    { id: "view.theme-dark", group: "View", label: "Theme: dark", run: () => st().setTheme("dark") },
    { id: "view.theme-light", group: "View", label: "Theme: light", run: () => st().setTheme("light") },
    { id: "view.theme-system", group: "View", label: "Theme: follow system", run: () => st().setTheme("system") },

    { id: "data.add-sheet", group: "Data", label: "Add sheet", enabled: isData, run: () => void addDataSheet(st().active!) },
    { id: "data.add-table", group: "Data", label: "Add table", enabled: isData, run: () => promptAddBlock(st().active!, "table") },
    { id: "data.add-list", group: "Data", label: "Add list", enabled: isData, run: () => promptAddBlock(st().active!, "list") },
    { id: "data.rename-block", group: "Data", label: "Rename current block…", enabled: isData, run: () => promptRenameBlock(st().active!, activeDoc()!.sel.block) },
    { id: "data.delete-block", group: "Data", label: "Delete current block", enabled: isData, run: () => deleteDataBlock(st().active!, activeDoc()!.sel.block) },

    { id: "data.next-problem", group: "Data", label: "Next problem", keys: "F8", inInput: true, enabled: isData, run: () => jumpToProblem(1) },
    { id: "data.prev-problem", group: "Data", label: "Previous problem", keys: "Shift+F8", inInput: true, enabled: isData, run: () => jumpToProblem(-1) },
    { id: "data.add-row", group: "Data", label: "Insert row below", keys: "$mod+Enter", inInput: true, enabled: isData, run: () => addRow(st().active!, true) },
    { id: "data.add-row-above", group: "Data", label: "Insert row above", keys: "$mod+Shift+Enter", inInput: true, enabled: isData, run: () => addRow(st().active!, false) },
    {
      id: "data.delete-row",
      group: "Data",
      label: "Delete row",
      keys: "$mod+Shift+Backspace",
      inInput: true,
      enabled: isData,
      run: () => {
        const d = activeDoc()
        if (!d) return
        const q = selectedRect(d.file)
        if (q) removeRows(d.file, q.r1, q.r2)
      },
    },
    { id: "data.fill-down", group: "Data", label: "Fill down", enabled: isData, run: () => fillCellDown(st().active!) },
    { id: "data.copy", group: "Data", label: "Copy selection", enabled: isData, run: () => copyCell(st().active!) },
    { id: "data.paste", group: "Data", label: "Paste at cell", enabled: isData, run: () => pasteCells(st().active!) },
    { id: "data.cut", group: "Data", label: "Cut selection", enabled: isData, run: () => copyCell(st().active!, true) },
    {
      id: "file.new-workbook",
      group: "File",
      label: "New empty workbook from open schema",
      enabled: () => useModeler.getState().active && !!useModeler.getState().schema,
      run: () => void useModeler.getState().dataFromSchema(useModeler.getState().schema!.file),
    },
    { id: "file.revert", group: "File", label: "Revert file", enabled: () => useModeler.getState().active && (!!useModeler.getState().schema || !!useModeler.getState().dataFile), run: () => void useModeler.getState().revert() },
    { id: "file.close-editor", group: "File", label: "Close editor", keys: "$mod+Alt+w", enabled: () => useModeler.getState().active && (!!useModeler.getState().schema || !!useModeler.getState().dataFile), run: () => useModeler.getState().closeEditor() },
    { id: "file.exit", group: "File", label: "Exit", hidden: true, run: () => window.close() },
    { id: "view.zoom-in", group: "View", label: "Zoom in", keys: "$mod+=", alt: ["$mod+Shift+="], inInput: true, run: () => zoomBy(0.1) },
    { id: "view.zoom-out", group: "View", label: "Zoom out", keys: "$mod+-", inInput: true, run: () => zoomBy(-0.1) },
    { id: "view.zoom-reset", group: "View", label: "Reset zoom", keys: "$mod+0", inInput: true, run: () => setZoom(1) },
    { id: "view.fullscreen", group: "View", label: "Toggle full screen", keys: "F11", inInput: true, run: () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()) },
    {
      id: "edit.duplicate",
      group: "Edit",
      label: "Fill down",
      keys: "$mod+d",
      hidden: true,
      enabled: isData,
      run: () => fillCellDown(st().active!),
    },
  ]
}

export function enabledCommands(): Command[] {
  return getCommands().filter((c) => !c.hidden && (!c.enabled || c.enabled()))
}
