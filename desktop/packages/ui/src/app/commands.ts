import { useStore } from "#stores/workspace"
import { fileKind, stripExt } from "#lib/utils"
import { activeDoc } from "#stores/workspace"
import { jumpToProblem } from "#lib/problems"
import { addBlock, addField, addSheet, deleteBlock, deleteField, duplicateField, moveField } from "#features/schema-editor"
import { addRow, copyCell, fillCellDown, pasteCells, removeRows, selectedRect } from "#features/data-editor"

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
const isSchema = () => activeDoc()?.kind === "schema" && !!activeDoc()?.def
const isData = () => activeDoc()?.kind === "data" && !!activeDoc()?.data

export function getCommands(): Command[] {
  return [
    { id: "palette", group: "General", label: "Command palette", keys: "$mod+Shift+p", alt: ["$mod+k"], inInput: true, run: () => st().setPalette("commands") },
    { id: "goto", group: "General", label: "Go to file or block…", keys: "$mod+p", inInput: true, run: () => st().setPalette("goto") },
    { id: "help", group: "General", label: "Keyboard shortcuts", keys: "?", alt: ["Shift+?"], run: () => st().setHelp(true) },

    {
      id: "file.new-schema",
      group: "File",
      label: "New schema",
      keys: "$mod+n",
      inInput: true,
      run: () => st().newSchema(),
    },
    {
      id: "file.new-data",
      group: "File",
      label: "New data file from schema",
      keys: "$mod+Shift+n",
      inInput: true,
      run: () => {
        const doc = activeDoc()
        const schemaFile = doc && doc.kind === "schema" ? doc.file : Object.keys(st().schemas)[0]
        if (!schemaFile) return st().toast("Create or open a schema first", "error")
        st().newDataFromSchema(schemaFile)
      },
    },
    {
      id: "file.schema-from-data",
      group: "File",
      label: "New schema from data file",
      inInput: true,
      run: () => {
        const doc = activeDoc()
        const dataFile = doc && doc.kind === "data" ? doc.file : st().files.find((f) => fileKind(f) === "data")
        if (!dataFile) return st().toast("Open or create a data file first", "error")
        void st().newSchemaFromData(dataFile)
      },
    },
    { id: "file.open", group: "File", label: "Open file…", keys: "$mod+o", inInput: true, run: () => st().openFromDisk() },
    { id: "file.save", group: "File", label: "Save", keys: "$mod+s", inInput: true, enabled: () => !!activeDoc(), run: () => commitThen(() => st().save()) },
    { id: "file.save-as", group: "File", label: "Save as…", keys: "$mod+Shift+s", inInput: true, enabled: () => !!activeDoc(), run: () => commitThen(async () => void (await st().saveAs())) },
    { id: "file.save-all", group: "File", label: "Save all", keys: "$mod+Alt+s", inInput: true, run: () => commitThen(() => st().saveAll()) },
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
    {
      id: "file.delete",
      group: "File",
      label: "Delete current file",
      enabled: () => !!activeDoc(),
      run: () => {
        const a = st().active
        if (a && window.confirm(`Delete ${a} from this workspace? This cannot be undone.`)) void st().deleteFile(a)
      },
    },

    {
      id: "file.rename",
      group: "File",
      label: "Rename current file…",
      enabled: () => !!activeDoc(),
      run: () => {
        const a = st().active
        if (!a) return
        st().askPrompt({
          title: "Rename file",
          label: "New name (the extension is kept)",
          initial: stripExt(a),
          confirmLabel: "Rename",
          onSubmit: (v) => void st().renameFile(a, v),
        })
      },
    },

    { id: "edit.undo", group: "Edit", label: "Undo", keys: "$mod+z", enabled: () => !!activeDoc(), run: () => st().undo() },
    { id: "edit.redo", group: "Edit", label: "Redo", keys: "$mod+Shift+z", alt: ["$mod+y"], enabled: () => !!activeDoc(), run: () => st().redo() },

    {
      id: "mcp.toggle",
      group: "MCP",
      label: "Start or stop the MCP server",
      enabled: () => !!st().platform?.mcp,
      run: async () => {
        const m = st().platform?.mcp
        if (!m) return
        const now = await m.status()
        const next = await m.setEnabled(!now.running)
        st().toast(next.running ? `MCP server running at ${next.url}` : "MCP server stopped")
      },
    },
    {
      id: "mcp.writes",
      group: "MCP",
      label: "Allow or block MCP writes",
      enabled: () => !!st().platform?.mcp,
      run: async () => {
        const m = st().platform?.mcp
        if (!m) return
        const now = await m.status()
        const next = await m.setWriteEnabled(!now.writeEnabled)
        st().toast(next.writeEnabled ? "MCP clients may now change files" : "MCP clients are read-only")
      },
    },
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
    { id: "view.details", group: "View", label: "Toggle field details panel", keys: "$mod+Alt+b", inInput: true, run: () => st().toggleDetails() },
    { id: "view.sidebar", group: "View", label: "Toggle sidebar", keys: "$mod+b", inInput: true, run: () => st().toggleSidebar() },
    { id: "view.problems", group: "View", label: "Toggle problems panel", keys: "$mod+j", inInput: true, run: () => st().toggleProblems() },
    { id: "view.next-tab", group: "View", label: "Next tab", keys: "$mod+Alt+ArrowRight", inInput: true, run: () => st().cycleTab(1) },
    { id: "view.prev-tab", group: "View", label: "Previous tab", keys: "$mod+Alt+ArrowLeft", inInput: true, run: () => st().cycleTab(-1) },
    { id: "view.theme-dark", group: "View", label: "Theme: dark", run: () => st().setTheme("dark") },
    { id: "view.theme-light", group: "View", label: "Theme: light", run: () => st().setTheme("light") },
    { id: "view.theme-system", group: "View", label: "Theme: follow system", run: () => st().setTheme("system") },

    { id: "schema.add-field", group: "Schema", label: "Add field", keys: "Alt+n", inInput: true, enabled: isSchema, run: () => addField(st().active!) },
    {
      id: "schema.duplicate-field",
      group: "Schema",
      label: "Duplicate field",
      enabled: isSchema,
      run: () => duplicateField(st().active!),
    },
    { id: "schema.move-up", group: "Schema", label: "Move field up", keys: "Alt+ArrowUp", enabled: isSchema, inInput: true, run: () => moveField(st().active!, -1) },
    { id: "schema.move-down", group: "Schema", label: "Move field down", keys: "Alt+ArrowDown", enabled: isSchema, inInput: true, run: () => moveField(st().active!, 1) },
    { id: "schema.delete-field", group: "Schema", label: "Delete field", enabled: isSchema, run: () => deleteField(st().active!) },
    { id: "schema.add-sheet", group: "Schema", label: "Add sheet", enabled: isSchema, run: () => addSheet(st().active!) },
    { id: "schema.add-table", group: "Schema", label: "Add table block", enabled: isSchema, run: () => addBlock(st().active!, "table") },
    { id: "schema.add-list", group: "Schema", label: "Add list block", enabled: isSchema, run: () => addBlock(st().active!, "list") },
    { id: "schema.delete-block", group: "Schema", label: "Delete block", enabled: isSchema, run: () => deleteBlock(st().active!) },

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
    {
      id: "edit.duplicate",
      group: "Edit",
      label: "Duplicate field / fill down",
      keys: "$mod+d",
      hidden: true,
      run: () => {
        if (isSchema()) duplicateField(st().active!)
        else if (isData()) fillCellDown(st().active!)
      },
    },
  ]
}

export function enabledCommands(): Command[] {
  return getCommands().filter((c) => !c.hidden && (!c.enabled || c.enabled()))
}
