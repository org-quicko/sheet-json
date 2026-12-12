import { createContext, useContext } from "react"

/** Everything the UI needs from its host (browser tab or Electron). */
export interface Platform {
  kind: "web" | "desktop"
  /** Human label for where files live, e.g. "Browser storage" or a folder path. */
  location(): Promise<string>
  capabilities: { mcp: boolean; generators: boolean; folder: boolean }
  listFiles(): Promise<string[]>
  readFile(name: string): Promise<string>
  writeFile(name: string, text: string): Promise<void>
  deleteFile(name: string): Promise<void>
  /** Pick a file from the user's disk and return its contents. */
  openFileDialog(): Promise<{ name: string; text: string } | null>
  /** Save a copy outside the workspace. Returns the chosen name or null if cancelled. */
  exportFile(suggestedName: string, text: string): Promise<string | null>
  /** Desktop: choose another workspace folder. */
  chooseFolder?(): Promise<boolean>
  /** Desktop: subscribe to external changes in the workspace. Returns unsubscribe. */
  onWorkspaceChanged?(cb: () => void): () => void
  /** Desktop: MCP server information. */
  mcp?: {
    status(): Promise<McpStatus>
    setEnabled(enabled: boolean): Promise<McpStatus>
    setWriteEnabled(enabled: boolean): Promise<McpStatus>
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
  writeEnabled: boolean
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
