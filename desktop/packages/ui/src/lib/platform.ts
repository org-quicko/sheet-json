import { createContext, useContext } from "react"

/** Everything the UI needs from its host (browser tab or Electron). */
export interface Platform {
  kind: "web" | "desktop"
  /** Human label for where files live, e.g. "Browser storage" or a folder path. */
  location(): Promise<string>
  capabilities: { mcp: boolean; generators: boolean; folder: boolean }
  listFiles(): Promise<string[]>
  /** `name` is a workspace file name, or a key returned by openFromDisk / saveAs. */
  readFile(name: string): Promise<string>
  writeFile(name: string, text: string): Promise<void>
  deleteFile(name: string): Promise<void>
  /**
   * Open files from anywhere on disk, in place. Each key is what readFile and writeFile accept for that file
   * (an absolute path on desktop). A file inside the workspace folder comes back under its bare name.
   * Missing where the host cannot keep a handle to the file; the UI then copies it into the workspace.
   */
  openFromDisk?(): Promise<{ key: string; text: string }[] | null>
  /** Ask where to save, write `text` there and return the key of the saved file, or null if cancelled. */
  saveAs?(suggestedName: string, text: string): Promise<{ key: string } | null>
  /** Pick a file from the user's disk and return its contents (a copy, not kept linked). */
  openFileDialog(): Promise<{ name: string; text: string } | null>
  /** Save a copy outside the workspace. Returns the chosen name or null if cancelled. */
  exportFile(suggestedName: string, text: string): Promise<string | null>
  /** Desktop: choose another workspace folder. */
  chooseFolder?(): Promise<boolean>
  /** Desktop: subscribe to external changes in the workspace. Returns unsubscribe. */
  onWorkspaceChanged?(cb: () => void): () => void
  /** Desktop: colour the window buttons to match the theme. */
  setWindowTheme?(dark: boolean): void
  /** Desktop: MCP server information. */
  mcp?: {
    status(): Promise<McpStatus>
  }
  /** Desktop: show a file (a workspace name or an opened file's key) in the system file manager. */
  revealFile?(name: string): Promise<void>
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
  claudeDesktopConfig: string
  error?: string
}

export const PlatformContext = createContext<Platform | null>(null)

export function usePlatform(): Platform {
  const p = useContext(PlatformContext)
  if (!p) throw new Error("PlatformContext is missing")
  return p
}
