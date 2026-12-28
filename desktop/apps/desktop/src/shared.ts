import type { McpStatus } from "@sheet-tools/ui"

/** Channel names shared by main, preload and renderer. */
export const CH = {
  changed: "ws:changed",
  legacyFiles: "ws:legacy-files",
  legacyFile: "ws:legacy-file",
  filesRequest: "files:request",
  filesReply: "files:reply",
  openDialog: "dialog:open",
  fetchText: "net:fetch-text",
  exportDialog: "dialog:export",
  mcpStatus: "mcp:status",
  windowTheme: "window:theme",
} as const

/** The operations the main process asks the renderer to run on the workspace files in IndexedDB. */
export type FileOp = "list" | "read" | "write" | "remove"

export interface FileRequest {
  id: number
  op: FileOp
  args: string[]
  /** When the main process gives up (ms since 1970). A request that is picked up later must not run: its caller was told it failed. */
  deadline: number
}

export interface FileReply {
  id: number
  ok: boolean
  value?: unknown
  error?: string
}

export interface SheetToolsApi {
  openDialog(): Promise<{ name: string; text: string } | null>
  exportDialog(name: string, text: string): Promise<string | null>
  /** Download the text at an http(s) address (from the main process: the page itself may only reach its own origin). */
  fetchText(url: string): Promise<string>
  /** The names of the .json files in the workspace folder that older versions used, to copy into IndexedDB once. */
  legacyFiles(): Promise<string[]>
  /** The text of one of them: they are sent one by one, because together they can be too large. */
  legacyFile(name: string): Promise<string>
  /** Serve the main process's file requests (for the MCP server) from IndexedDB. */
  serveFiles(handler: (op: FileOp, args: string[]) => Promise<unknown>): void
  onChanged(cb: () => void): () => void
  /** Colour the window buttons (minimise, maximise, close) to match the app theme. */
  setWindowTheme(dark: boolean): void
  mcpStatus(): Promise<McpStatus>
}
