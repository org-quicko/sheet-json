import { app, dialog, type BrowserWindow } from "electron"
import { autoUpdater } from "electron-updater"

/**
 * Checks GitHub Releases for a newer version in the background and offers to restart once it is downloaded.
 * Only runs in a packaged build; on Linux it applies to the AppImage (a .deb is updated by the user).
 */
export function initAutoUpdate(getWindow: () => BrowserWindow | null) {
  if (!app.isPackaged || process.env["SHEET_TOOLS_NO_UPDATE"]) return

  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on("error", (err) => console.warn("Update check failed:", err.message))
  autoUpdater.on("update-downloaded", async (info) => {
    const win = getWindow()
    const options = {
      type: "info" as const,
      buttons: ["Restart now", "Later"],
      defaultId: 0,
      cancelId: 1,
      message: `Sheet Tools ${info.version} is ready to install.`,
      detail: "Restart to finish updating. It will otherwise install the next time you quit.",
    }
    const { response } = win ? await dialog.showMessageBox(win, options) : await dialog.showMessageBox(options)
    if (response === 0) autoUpdater.quitAndInstall()
  })
  void autoUpdater.checkForUpdates().catch(() => undefined)
}
