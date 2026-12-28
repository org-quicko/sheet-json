import { app, BrowserWindow, dialog } from "electron"
import { promises as fs } from "node:fs"
import { randomBytes } from "node:crypto"
import { join } from "node:path"
import { createSheetToolsServer, startHttp, type McpHost, type RunningHttp } from "@sheet-tools/mcp"
import type { McpStatus } from "@sheet-tools/ui"

interface Config {
  token: string
}

const PORT = 7421

/**
 * Owns the local MCP server. It runs for as long as the app is open: localhost only, protected by a bearer token the user never
 * has to see. Destructive steps (deleting, overwriting, reaching outside the workspace) still ask in a dialog. The workspace files are
 * in IndexedDB in the app window, so `files` reaches them through the window.
 */
export class McpManager {
  private cfg: Config = { token: "" }
  private http: RunningHttp | null = null
  private activity: McpStatus["activity"] = []
  private requests = 0
  private error: string | undefined
  /** Paths outside the workspace approved since the app started. Shared by the server of every request. */
  private approved = new Set<string>()

  constructor(
    private files: McpHost["files"],
    private getWindow: () => BrowserWindow | null,
    private onActivity: () => void,
  ) {}

  private get file() {
    return join(app.getPath("userData"), "mcp.json")
  }

  async init() {
    try {
      this.cfg = { ...this.cfg, ...JSON.parse(await fs.readFile(this.file, "utf8")) }
    } catch {
      /* first run */
    }
    if (!this.cfg.token) {
      this.cfg.token = randomBytes(24).toString("base64url")
      await this.persist()
    }
    await this.start()
  }

  private async persist() {
    await fs.mkdir(app.getPath("userData"), { recursive: true })
    await fs.writeFile(this.file, JSON.stringify(this.cfg, null, 2), { mode: 0o600 })
  }

  private async start() {
    if (this.http) return
    this.error = undefined
    try {
      this.http = await startHttp({
        token: this.cfg.token,
        preferredPort: PORT,
        onRequest: () => void this.requests++,
        createServer: () =>
          createSheetToolsServer({
            files: this.files,
            approved: this.approved,
            external: { read: (p) => fs.readFile(p, "utf8"), write: (p, t) => fs.writeFile(p, t, "utf8") },
            confirm: async (message, detail) => {
              const win = this.getWindow()
              const opts = { type: "question" as const, buttons: ["Allow", "Cancel"], defaultId: 1, cancelId: 1, message, detail: detail ?? "" }
              return (win ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts)).response === 0
            },
            onActivity: (a) => {
              this.activity = [{ time: Date.now(), ...a }, ...this.activity].slice(0, 50)
              this.onActivity()
            },
          }),
      })
    } catch (e) {
      this.error = (e as Error).message
    }
  }

  private async stop() {
    await this.http?.close()
    this.http = null
  }

  status(): McpStatus {
    const url = this.http?.url ?? `http://127.0.0.1:${PORT}/mcp`
    const token = this.cfg.token
    return {
      running: !!this.http,
      url,
      token,
      requests: this.requests,
      activity: this.activity,
      error: this.error,
      claudeCodeCommand: `claude mcp add --transport http sheet-tools ${url} --header "Authorization: Bearer ${token}"`,
      codexConfig: `[mcp_servers.sheet-tools]\nurl = "${url}"\nhttp_headers = { Authorization = "Bearer ${token}" }\n`,
      claudeDesktopConfig: JSON.stringify(
        { mcpServers: { "sheet-tools": { command: "npx", args: ["-y", "mcp-remote", url, "--header", `Authorization:Bearer ${token}`] } } },
        null,
        2,
      ),
    }
  }

  dispose() {
    return this.stop()
  }
}
