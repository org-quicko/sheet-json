import { idbFiles, type Platform } from "@sheet-tools/ui"
import type { FileOp, SheetToolsApi } from "../shared"

declare global {
  interface Window {
    sheetTools: SheetToolsApi
  }
}

/** Desktop implementation: workspace files live in IndexedDB. The MCP server in the main process reaches them through this window. */
export function createDesktopPlatform(): Platform {
  const api = window.sheetTools
  api.serveFiles((op: FileOp, args: string[]) => {
    const [name = "", text = ""] = args
    switch (op) {
      case "list":
        return idbFiles.list()
      case "read":
        return idbFiles.read(name)
      case "write":
        return idbFiles.write(name, text)
      case "remove":
        return idbFiles.remove(name)
    }
  })
  return {
    kind: "desktop",
    capabilities: { mcp: true, generators: false, folder: false },
    location: async () => "App storage",
    listFiles: () => idbFiles.list(),
    readFile: (n) => idbFiles.read(n),
    writeFile: (n, t) => idbFiles.write(n, t),
    createFile: (n, t) => idbFiles.create(n, t),
    renameFile: (from, to) => idbFiles.rename(from, to),
    deleteFile: (n) => idbFiles.remove(n),
    openFileDialog: () => api.openDialog(),
    exportFile: (n, t) => api.exportDialog(n, t),
    async fetchText(url) {
      try {
        return await api.fetchText(url)
      } catch (e) {
        // Electron puts "Error invoking remote method '…': Error: " before the message of an error thrown in the main process.
        throw new Error((e as Error).message.replace(/^Error invoking remote method '[^']*': (\w*Error: )?/, ""), { cause: e })
      }
    },
    onWorkspaceChanged: (cb) => api.onChanged(cb),
    setWindowTheme: (dark) => api.setWindowTheme(dark),
    mcp: { status: () => api.mcpStatus() },
    copyText: (t) => navigator.clipboard.writeText(t),
  }
}
