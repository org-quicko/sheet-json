import type { Platform } from "@sheet-tools/ui"
import type { SheetToolsApi } from "../shared"

declare global {
  interface Window {
    sheetTools: SheetToolsApi
  }
}

export function createDesktopPlatform(): Platform {
  const api = window.sheetTools
  return {
    kind: "desktop",
    capabilities: { mcp: false, generators: false, folder: true },
    location: () => api.location(),
    listFiles: () => api.list(),
    readFile: (n) => api.read(n),
    writeFile: (n, t) => api.write(n, t),
    deleteFile: (n) => api.remove(n),
    openFileDialog: () => api.openDialog(),
    exportFile: (n, t) => api.exportDialog(n, t),
    chooseFolder: () => api.choose(),
    onWorkspaceChanged: (cb) => api.onChanged(cb),
  }
}
