import { createContext, useContext } from "react"

/** Everything the UI needs from its host (browser tab or Electron). */
export interface Platform {
  kind: "web" | "desktop"
  /** Human label for where files live, e.g. "Browser storage". */
  location(): Promise<string>
  capabilities: { mcp: boolean; generators: boolean; folder: boolean }
  listFiles(): Promise<string[]>
  /** Workspace files (IndexedDB on web and desktop), by bare file name. */
  readFile(name: string): Promise<string>
  writeFile(name: string, text: string): Promise<void>
  /** Writes a new file. False when the name is taken: the store decides, because another tab can have added the file. */
  createFile(name: string, text: string): Promise<boolean>
  /** Moves a file to a free name, all or nothing. False when the name is taken. */
  renameFile(from: string, to: string): Promise<boolean>
  deleteFile(name: string): Promise<void>
  /** Pick a file from the user's disk and return its contents (a copy, not kept linked). */
  openFileDialog(): Promise<{ name: string; text: string } | null>
  /** Download the text at an http(s) address. Throws with a reason the person can act on. */
  fetchText(url: string): Promise<string>
  /** Save a copy outside the workspace. Returns the chosen name or null if cancelled. */
  exportFile(suggestedName: string, text: string): Promise<string | null>
  /** Desktop: subscribe to changes that MCP tools make in the workspace. Returns unsubscribe. */
  onWorkspaceChanged?(cb: () => void): () => void
  /** Desktop: colour the window buttons to match the theme. */
  setWindowTheme?(dark: boolean): void
  /** Desktop: MCP server information. */
  mcp?: {
    status(): Promise<McpStatus>
  }
  /** Copy text to the system clipboard. */
  copyText?(text: string): Promise<void>
}

export interface McpActivity {
  time: number
  tool: string
  ok: boolean
  summary: string
}

export interface McpStatus {
  running: boolean
  url: string
  token: string
  requests: number
  activity: McpActivity[]
  claudeCodeCommand: string
  /** The server as an entry for Codex's config.toml. */
  codexConfig: string
  claudeDesktopConfig: string
  error?: string
}

export const PlatformContext = createContext<Platform | null>(null)

export function usePlatform(): Platform {
  const p = useContext(PlatformContext)
  if (!p) throw new Error("PlatformContext is missing")
  return p
}
