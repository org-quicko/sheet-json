import { contextBridge, ipcRenderer } from "electron"
import { CH, type FileReply, type FileRequest, type SheetToolsApi } from "../shared"

const api: SheetToolsApi = {
  openDialog: () => ipcRenderer.invoke(CH.openDialog),
  exportDialog: (name, text) => ipcRenderer.invoke(CH.exportDialog, name, text),
  fetchText: (url) => ipcRenderer.invoke(CH.fetchText, url),
  legacyFiles: () => ipcRenderer.invoke(CH.legacyFiles),
  legacyFile: (name) => ipcRenderer.invoke(CH.legacyFile, name),
  serveFiles(handler) {
    ipcRenderer.removeAllListeners(CH.filesRequest)
    ipcRenderer.on(CH.filesRequest, async (_e, req: FileRequest) => {
      if (Date.now() >= req.deadline) return
      let reply: FileReply
      try {
        reply = { id: req.id, ok: true, value: await handler(req.op, req.args) }
      } catch (e) {
        reply = { id: req.id, ok: false, error: (e as Error).message }
      }
      ipcRenderer.send(CH.filesReply, reply)
    })
  },
  mcpStatus: () => ipcRenderer.invoke(CH.mcpStatus),
  setWindowTheme: (dark) => ipcRenderer.send(CH.windowTheme, !!dark),
  onChanged(cb) {
    const handler = () => cb()
    ipcRenderer.on(CH.changed, handler)
    return () => ipcRenderer.removeListener(CH.changed, handler)
  },
}

contextBridge.exposeInMainWorld("sheetTools", api)
