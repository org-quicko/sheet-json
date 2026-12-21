import { app, BrowserWindow, dialog, ipcMain, Menu, net, shell, type MenuItemConstructorOptions } from "electron"
import { promises as fs } from "node:fs"
import { basename, join } from "node:path"
import { CH } from "../shared"
import { McpManager } from "./mcp-manager"
import { RendererFiles } from "./renderer-files"
import { initAutoUpdate } from "./updater"

const isMac = process.platform === "darwin"
const isDev = !app.isPackaged
/** Height of the app's own title bar, in pixels (h-10 in the UI). */
const TITLEBAR_H = 40

let win: BrowserWindow | null = null
let mcp: McpManager

async function loadConfig(): Promise<{ workspace?: string }> {
  try {
    return JSON.parse(await fs.readFile(join(app.getPath("userData"), "config.json"), "utf8"))
  } catch {
    return {}
  }
}

const MAX_FILE = 100_000_000

/**
 * The .json files of the workspace folder that versions before IndexedDB used. The renderer copies them into IndexedDB once.
 * The folder itself is left as it is.
 */
async function legacyFiles(): Promise<{ name: string; text: string }[]> {
  const dir = process.env["SHEET_TOOLS_WORKSPACE"] || (await loadConfig()).workspace || join(app.getPath("documents"), "Sheet Tools")
  let names: string[]
  try {
    names = (await fs.readdir(dir, { withFileTypes: true })).filter((e) => e.isFile() && e.name.endsWith(".json") && !e.name.startsWith(".")).map((e) => e.name)
  } catch {
    return []
  }
  const out: { name: string; text: string }[] = []
  for (const name of names) {
    const p = join(dir, name)
    if ((await fs.stat(p)).size <= MAX_FILE) out.push({ name, text: await fs.readFile(p, "utf8") })
  }
  return out
}

function registerIpc() {
  ipcMain.handle(CH.legacyFiles, () => legacyFiles())
  ipcMain.handle(CH.mcpStatus, () => mcp.status())
  // The window buttons are drawn over the app's own title bar (Windows and Linux), so they follow the app theme.
  ipcMain.on(CH.windowTheme, (_e, dark: boolean) => {
    if (!isMac) win?.setTitleBarOverlay({ color: dark ? "#111113" : "#fafafa", symbolColor: dark ? "#e4e4e7" : "#27272a", height: TITLEBAR_H })
  })
  ipcMain.handle(CH.openDialog, async () => {
    const res = await dialog.showOpenDialog(win!, { title: "Open file", properties: ["openFile"], filters: [{ name: "JSON", extensions: ["json"] }] })
    const file = res.filePaths[0]
    if (res.canceled || !file) return null
    if ((await fs.stat(file)).size > MAX_FILE) throw new Error(`${basename(file)} is too large`)
    return { name: basename(file), text: await fs.readFile(file, "utf8") }
  })
  ipcMain.handle(CH.fetchText, async (_e, url: string) => {
    const address = new URL(String(url))
    if (address.protocol !== "https:" && address.protocol !== "http:") throw new Error("Only http and https addresses can be imported.")
    let res: Response
    try {
      res = await net.fetch(address.href, { signal: AbortSignal.timeout(30_000) })
    } catch (e) {
      throw new Error(`the server cannot be reached (${(e as Error).message})`, { cause: e })
    }
    if (!res.ok) throw new Error(`the server answered ${res.status} ${res.statusText}`.trim())
    if (Number(res.headers.get("content-length") ?? 0) > MAX_FILE) throw new Error("the file is too large")
    const text = await res.text()
    if (text.length > MAX_FILE) throw new Error("the file is too large")
    return text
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
    mcp = new McpManager(new RendererFiles(() => win), () => win, () => win?.webContents.send(CH.changed))
    await mcp.init()
    registerIpc()
    buildMenu()
    createWindow()
    initAutoUpdate(() => win)
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
  app.on("before-quit", () => void mcp?.dispose())
  app.on("window-all-closed", () => {
    if (!isMac) app.quit()
  })
}
