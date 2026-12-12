import { useState } from "react"
import { Copy, FolderOpen, Redo2, Save, Undo2 } from "lucide-react"
import { useModeler } from "#stores/modeler"
import { useStore } from "#stores/workspace"
import { Button } from "#components/ui"
import { ContextMenu, type MenuItem } from "#components/context-menu"
import { getCommands } from "./commands"

const REPO_URL = "https://github.com/org-quicko/sheet-json"
/** Where the Documentation and Report an issue items go. Point DOCS_URL at the docs site once there is one. */
const DOCS_URL = `${REPO_URL}#readme`
const ISSUES_URL = `${REPO_URL}/issues`
const link = (url: string) => () => void window.open(url, "_blank", "noopener")

/** A menu entry that runs an app command: its label, shortcut and enabled state come from the command itself. */
function cmd(id: string, label?: string, icon?: React.ReactNode): MenuItem {
  const c = getCommands().find((x) => x.id === id)
  if (!c) return { label: label ?? id, disabled: true, run: () => {} }
  return { label: label ?? c.label, icon, keys: c.keys, disabled: c.enabled ? !c.enabled() : false, run: () => void c.run() }
}

const menus: { name: string; items: () => MenuItem[] }[] = [
  {
    name: "File",
    items: () => [
      { label: "Open file…", icon: <FolderOpen />, keys: "$mod+o", run: () => void useModeler.getState().importFile() },
      "separator",
      cmd("file.save", undefined, <Save />),
      cmd("file.save-all"),
    ],
  },
  {
    name: "Edit",
    items: () => [
      cmd("edit.undo", undefined, <Undo2 />),
      cmd("edit.redo", undefined, <Redo2 />),
      "separator",
      cmd("data.copy", "Copy", <Copy />),
      cmd("data.paste", "Paste"),
      cmd("data.fill-down", "Fill down"),
      "separator",
      cmd("data.add-row", "Insert row below"),
      cmd("data.add-row-above", "Insert row above"),
      cmd("data.delete-row"),
    ],
  },
  {
    name: "View",
    items: () => [
      cmd("view.sidebar", "Toggle side bar"),
      cmd("palette", "Command palette…"),
      cmd("goto", "Go to file or block…"),
      "separator",
      cmd("view.theme-dark", "Dark theme"),
      cmd("view.theme-light", "Light theme"),
      cmd("view.theme-system", "Follow system theme"),
    ],
  },
  {
    name: "Help",
    items: () => [
      cmd("help", "Keyboard shortcuts"),
      { label: "Documentation", run: link(DOCS_URL) },
      "separator",
      { label: "Report an issue", run: link(ISSUES_URL) },
      { label: "Sheet Tools on GitHub", run: link(REPO_URL) },
    ],
  },
]

/** The menu bar in the title bar: the same on desktop and web. Hovering another menu while one is open switches to it. */
export function MenuBar() {
  const [open, setOpen] = useState<{ name: string; x: number; y: number } | null>(null)
  // re-read command state (enabled, shortcuts) whenever the app state changes
  useStore((s) => s.active)
  useModeler((s) => s.view)
  const show = (name: string, el: HTMLElement) => {
    const r = el.getBoundingClientRect()
    setOpen({ name, x: r.left, y: r.bottom + 4 })
  }
  const current = open ? menus.find((m) => m.name === open.name) : undefined
  return (
    <nav aria-label="Menu" className="no-drag flex items-center">
      {menus.map((m) => (
        <Button
          key={m.name}
          variant="ghost"
          className="px-2"
          aria-haspopup="menu"
          aria-expanded={open?.name === m.name}
          onClick={(e) => (open?.name === m.name ? setOpen(null) : show(m.name, e.currentTarget))}
          onMouseEnter={(e) => open && open.name !== m.name && show(m.name, e.currentTarget)}
        >
          {m.name}
        </Button>
      ))}
      <ContextMenu menu={open && current ? { x: open.x, y: open.y, items: current.items() } : null} onClose={() => setOpen(null)} />
    </nav>
  )
}
