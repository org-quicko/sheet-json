import { contextBridge, ipcRenderer } from "electron"
import { CH, type SheetToolsApi } from "../shared"

const api: SheetToolsApi = {
  location: () => ipcRenderer.invoke(CH.location),
  list: () => ipcRenderer.invoke(CH.list),
  read: (name) => ipcRenderer.invoke(CH.read, name),
  write: (name, text) => ipcRenderer.invoke(CH.write, name, text),
  remove: (name) => ipcRenderer.invoke(CH.remove, name),
  choose: () => ipcRenderer.invoke(CH.choose),
  openDialog: () => ipcRenderer.invoke(CH.openDialog),
  openFiles: () => ipcRenderer.invoke(CH.openFiles),
  saveDialog: (name, text) => ipcRenderer.invoke(CH.saveDialog, name, text),
  exportDialog: (name, text) => ipcRenderer.invoke(CH.exportDialog, name, text),
  mcpStatus: () => ipcRenderer.invoke(CH.mcpStatus),
  reveal: (name) => ipcRenderer.invoke(CH.reveal, name),
  setWindowTheme: (dark) => ipcRenderer.send(CH.windowTheme, !!dark),
  onChanged(cb) {
    const handler = () => cb()
    ipcRenderer.on(CH.changed, handler)
    return () => ipcRenderer.removeListener(CH.changed, handler)
  },
}

contextBridge.exposeInMainWorld("sheetTools", api)
