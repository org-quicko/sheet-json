import { app, BrowserWindow, dialog, ipcMain, Menu, shell, type MenuItemConstructorOptions } from "electron"
import { promises as fs } from "node:fs"
import { basename, join } from "node:path"
import { CH } from "../shared"
import { Workspace } from "@sheet-tools/mcp"
import { McpManager } from "./mcp-manager"

const isMac = process.platform === "darwin"
const isDev = !app.isPackaged

let win: BrowserWindow | null = null
let workspace: Workspace
let mcp: McpManager

async function loadConfig(): Promise<{ workspace?: string }> {
  try {
    return JSON.parse(await fs.readFile(join(app.getPath("userData"), "config.json"), "utf8"))
  } catch {
    return {}
  }
}

async function saveConfig(cfg: { workspace?: string }) {
  await fs.mkdir(app.getPath("userData"), { recursive: true })
  await fs.writeFile(join(app.getPath("userData"), "config.json"), JSON.stringify(cfg, null, 2))
}

function notifyChanged() {
  win?.webContents.send(CH.changed)
}

function registerIpc() {
  ipcMain.handle(CH.location, () => workspace.dir)
  ipcMain.handle(CH.list, () => workspace.list())
  ipcMain.handle(CH.read, (_e, name: string) => workspace.read(name))
  ipcMain.handle(CH.write, (_e, name: string, text: string) => {
    if (typeof text !== "string" || text.length > 200_000_000) throw new Error("Invalid content")
    return workspace.write(name, text)
  })
  ipcMain.handle(CH.remove, (_e, name: string) => workspace.remove(name))
  ipcMain.handle(CH.mcpStatus, () => mcp.status())
  ipcMain.handle(CH.mcpEnable, (_e, v: boolean) => mcp.setEnabled(!!v))
  ipcMain.handle(CH.mcpWrite, (_e, v: boolean) => mcp.setWrite(!!v))
  ipcMain.handle(CH.choose, async () => {
    const res = await dialog.showOpenDialog(win!, { title: "Choose workspace folder", properties: ["openDirectory", "createDirectory"] })
    if (res.canceled || !res.filePaths[0]) return false
    workspace.dir = res.filePaths[0]
    await workspace.ensure()
    await saveConfig({ workspace: workspace.dir })
    workspace.watch(notifyChanged)
    return true
  })
  ipcMain.handle(CH.openDialog, async () => {
    const res = await dialog.showOpenDialog(win!, { title: "Import file", properties: ["openFile"], filters: [{ name: "JSON", extensions: ["json"] }] })
    const file = res.filePaths[0]
    if (res.canceled || !file) return null
    return { name: basename(file), text: await fs.readFile(file, "utf8") }
  })
  ipcMain.handle(CH.exportDialog, async (_e, name: string, text: string) => {
    const res = await dialog.showSaveDialog(win!, { title: "Export a copy", defaultPath: join(app.getPath("documents"), basename(String(name))), filters: [{ name: "JSON", extensions: ["json"] }] })
    if (res.canceled || !res.filePath) return null
    await fs.writeFile(res.filePath, String(text), "utf8")
    return basename(res.filePath)
  })
}

function buildMenu() {
  // No Undo/Redo roles on purpose: the app has its own document-level undo bound to the same keys.
  const edit: MenuItemConstructorOptions = { label: "Edit", submenu: [{ role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }] }
  const view: MenuItemConstructorOptions = {
    label: "View",
    submenu: [{ role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { type: "separator" }, { role: "togglefullscreen" }, ...(isDev ? ([{ role: "toggleDevTools" }] as MenuItemConstructorOptions[]) : [])],
  }
  const template: MenuItemConstructorOptions[] = [
    ...(isMac ? ([{ role: "appMenu" }] as MenuItemConstructorOptions[]) : []),
    ...(isMac ? [] : ([{ label: "File", submenu: [{ role: "quit" }] }] as MenuItemConstructorOptions[])),
    edit,
    view,
    { role: "windowMenu" },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    show: false,
    backgroundColor: "#09090b",
    title: "Sheet Tools",
    ...(isMac ? { titleBarStyle: "hiddenInset" as const, trafficLightPosition: { x: 14, y: 12 } } : {}),
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  })
  win.once("ready-to-show", () => win?.show())
  win.on("closed", () => (win = null))

  // Never navigate the app window away, and open only https links in the system browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) void shell.openExternal(url)
    return { action: "deny" }
  })
  win.webContents.on("will-navigate", (e, url) => {
    if (url !== win?.webContents.getURL()) e.preventDefault()
  })

  const devUrl = process.env["ELECTRON_RENDERER_URL"]
  if (isDev && devUrl) void win.loadURL(devUrl)
  else void win.loadFile(join(__dirname, "../renderer/index.html"))
}

const lock = app.requestSingleInstanceLock()
if (!lock) {
  app.quit()
} else {
  app.on("second-instance", () => {
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })
  app.whenReady().then(async () => {
    const cfg = await loadConfig()
    workspace = new Workspace(process.env["SHEET_TOOLS_WORKSPACE"] || cfg.workspace || join(app.getPath("documents"), "Sheet Tools"))
    await workspace.ensure()
    mcp = new McpManager(() => workspace, () => win, () => win?.webContents.send(CH.changed))
    await mcp.init()
    registerIpc()
    buildMenu()
    createWindow()
    workspace.watch(notifyChanged)
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
  app.on("before-quit", () => void mcp?.dispose())
  app.on("window-all-closed", () => {
    workspace?.unwatch()
    if (!isMac) app.quit()
  })
}
