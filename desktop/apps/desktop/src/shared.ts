import type { McpStatus } from "@sheet-tools/ui"

/** Channel names shared by main, preload and renderer. */
export const CH = {
  location: "ws:location",
  list: "ws:list",
  read: "ws:read",
  write: "ws:write",
  remove: "ws:delete",
  choose: "ws:choose",
  changed: "ws:changed",
  openDialog: "dialog:open",
  openFiles: "dialog:open-files",
  saveDialog: "dialog:save",
  exportDialog: "dialog:export",
  mcpStatus: "mcp:status",
  mcpEnable: "mcp:enable",
  mcpWrite: "mcp:write",
} as const

export interface SheetToolsApi {
  location(): Promise<string>
  list(): Promise<string[]>
  read(name: string): Promise<string>
  write(name: string, text: string): Promise<void>
  remove(name: string): Promise<void>
  choose(): Promise<boolean>
  openDialog(): Promise<{ name: string; text: string } | null>
  /** Open files anywhere on disk. Keys are accepted by read/write afterwards; workspace files come back as bare names. */
  openFiles(): Promise<{ key: string; text: string }[] | null>
  /** Ask where to save, write there, and return the file key. */
  saveDialog(name: string, text: string): Promise<{ key: string } | null>
  exportDialog(name: string, text: string): Promise<string | null>
  onChanged(cb: () => void): () => void
  mcpStatus(): Promise<McpStatus>
  mcpSetEnabled(v: boolean): Promise<McpStatus>
  mcpSetWrite(v: boolean): Promise<McpStatus>
}
