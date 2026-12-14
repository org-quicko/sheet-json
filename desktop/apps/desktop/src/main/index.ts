import { app, BrowserWindow, dialog, ipcMain, Menu, shell, type MenuItemConstructorOptions } from "electron"
import { promises as fs } from "node:fs"
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path"
import { CH } from "../shared"
import { Workspace } from "@sheet-tools/mcp"
import { McpManager } from "./mcp-manager"
import { initAutoUpdate } from "./updater"

const isMac = process.platform === "darwin"
const isDev = !app.isPackaged
/** Height of the app's own title bar, in pixels (h-10 in the UI). */
const TITLEBAR_H = 40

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

/**
 * Files outside the workspace folder. The renderer may only read or write a path that the user picked in
 * an open or save dialog during this session, so a compromised page cannot reach the rest of the disk.
 */
const approved = new Set<string>()
const MAX_FILE = 100_000_000

function approve(path: string): string {
  const p = resolve(path)
  approved.add(p)
  return p
}

function approvedPath(key: string): string {
  const p = resolve(key)
  if (!approved.has(p) || !p.endsWith(".json")) throw new Error("This file was not opened or saved through a dialog.")
  return p
}

/** A file in the workspace folder is addressed by its bare name; any other file by its absolute path. */
function toKey(path: string): string {
  const name = basename(path)
  try {
    if (resolve(dirname(path)) === resolve(workspace.dir)) {
      workspace.path(name)
      return name
    }
  } catch {
    /* not a valid workspace name: keep the full path */
  }
  return resolve(path)
}

function registerIpc() {
  ipcMain.handle(CH.location, () => workspace.dir)
  ipcMain.handle(CH.list, () => workspace.list())
  ipcMain.handle(CH.read, async (_e, name: string) => {
    if (!isAbsolute(String(name))) return workspace.read(name)
    const p = approvedPath(name)
    if ((await fs.stat(p)).size > MAX_FILE) throw new Error("File is too large")
    return fs.readFile(p, "utf8")
  })
  ipcMain.handle(CH.write, async (_e, name: string, text: string) => {
    if (typeof text !== "string" || text.length > 200_000_000) throw new Error("Invalid content")
    if (!isAbsolute(String(name))) return workspace.write(name, text)
    const p = approvedPath(name)
    const tmp = join(dirname(p), `.${basename(p)}.${process.pid}.tmp`)
    await fs.writeFile(tmp, text, "utf8")
    await fs.rename(tmp, p)
  })
  ipcMain.handle(CH.remove, (_e, name: string) => workspace.remove(name))
  ipcMain.handle(CH.mcpStatus, () => mcp.status())
  // The window buttons are drawn over the app's own title bar (Windows and Linux), so they follow the app theme.
  ipcMain.on(CH.windowTheme, (_e, dark: boolean) => {
    if (!isMac) win?.setTitleBarOverlay({ color: dark ? "#111113" : "#fafafa", symbolColor: dark ? "#e4e4e7" : "#27272a", height: TITLEBAR_H })
  })
  ipcMain.handle(CH.reveal, (_e, name: string) => {
    const key = String(name)
    let p: string
    if (isAbsolute(key)) p = approvedPath(key)
    else {
      p = resolve(workspace.dir, key)
      if (!p.startsWith(resolve(workspace.dir) + sep)) throw new Error(`Invalid file name: ${key}`)
    }
    shell.showItemInFolder(p)
  })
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
  ipcMain.handle(CH.openFiles, async () => {
    const res = await dialog.showOpenDialog(win!, {
      title: "Open file",
      defaultPath: workspace.dir,
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "Sheet Tools JSON", extensions: ["json"] }],
    })
    if (res.canceled) return null
    const out: { key: string; text: string }[] = []
    for (const file of res.filePaths) {
      const p = approve(file)
      if ((await fs.stat(p)).size > MAX_FILE) throw new Error(`${basename(p)} is too large`)
      out.push({ key: toKey(p), text: await fs.readFile(p, "utf8") })
    }
    return out
  })
  ipcMain.handle(CH.saveDialog, async (_e, name: string, text: string) => {
    if (typeof text !== "string" || text.length > 200_000_000) throw new Error("Invalid content")
    const suggested = basename(String(name))
    const res = await dialog.showSaveDialog(win!, { title: "Save file", defaultPath: join(workspace.dir, suggested), filters: [{ name: "Sheet Tools JSON", extensions: ["json"] }] })
    if (res.canceled || !res.filePath) return null
    // Keep the .schema.json / .data.json convention when the person typed a bare name.
    const ext = suggested.endsWith(".schema.json") ? ".schema.json" : suggested.endsWith(".data.json") ? ".data.json" : ".json"
    let path = res.filePath
    if (!path.endsWith(".json")) path += ext
    const p = approve(path)
    await fs.writeFile(p, text, "utf8")
    return { key: toKey(p) }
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
  // One menu for desktop and web: the app draws its own File menu in the title bar, so the native bar is removed.
  // macOS keeps a minimal app menu (it cannot be removed there, and its Edit items make copy and paste work).
  if (!isMac) {
    Menu.setApplicationMenu(null)
    return
  }
  const template: MenuItemConstructorOptions[] = [{ role: "appMenu" }, edit, { role: "windowMenu" }]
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
    // Packaged builds take the icon from build/icon.png; this covers dev runs on Windows and Linux.
    ...(isDev && !isMac ? { icon: join(app.getAppPath(), "build/icon.png") } : {}),
    // No native title bar or menu row: the app draws its own, and on Windows and Linux the window buttons are drawn into it.
    ...(isMac
      ? { titleBarStyle: "hiddenInset" as const, trafficLightPosition: { x: 14, y: 12 } }
      : { titleBarStyle: "hidden" as const, titleBarOverlay: { color: "#111113", symbolColor: "#e4e4e7", height: TITLEBAR_H } }),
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
    initAutoUpdate(() => win)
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
