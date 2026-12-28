import { ipcMain, type BrowserWindow } from "electron"
import { CH, type FileOp, type FileReply, type FileRequest } from "../shared"

const TIMEOUT = 30_000

/** A bare .json file name, as the workspace uses. */
function checkName(name: string): string {
  if (typeof name !== "string" || !name.endsWith(".json") || name.startsWith(".") || /[\\/]/.test(name) || name.length > 200) {
    throw new Error(`Invalid file name: ${name}`)
  }
  return name
}

/**
 * The workspace files, for the MCP server. They live in IndexedDB in the app window, so each call is sent to the window and
 * answered there. With no window open there is no workspace to reach.
 */
export class RendererFiles {
  private seq = 0
  private pending = new Map<number, { resolve(v: unknown): void; reject(e: Error): void; timer: NodeJS.Timeout }>()

  constructor(private getWindow: () => BrowserWindow | null) {
    ipcMain.on(CH.filesReply, (e, reply: FileReply) => {
      if (e.sender !== this.getWindow()?.webContents) return
      const call = this.pending.get(reply.id)
      if (!call) return
      this.pending.delete(reply.id)
      clearTimeout(call.timer)
      if (reply.ok) call.resolve(reply.value)
      else call.reject(new Error(reply.error ?? "File operation failed"))
    })
  }

  private call<T>(op: FileOp, args: string[] = []): Promise<T> {
    const win = this.getWindow()
    if (!win) return Promise.reject(new Error("Open the Sheet Tools window: the workspace files are kept in its storage."))
    const id = ++this.seq
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error("The Sheet Tools window did not answer in time."))
      }, TIMEOUT)
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer })
      const req: FileRequest = { id, op, args, deadline: Date.now() + TIMEOUT }
      win.webContents.send(CH.filesRequest, req)
    })
  }

  list = () => this.call<string[]>("list")
  read = (name: string) => this.call<string>("read", [checkName(name)])
  write = async (name: string, text: string) => void (await this.call("write", [checkName(name), String(text)]))
  remove = async (name: string) => void (await this.call("remove", [checkName(name)]))
}
