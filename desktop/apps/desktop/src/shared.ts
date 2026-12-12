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
  exportDialog: "dialog:export",
} as const

export interface SheetToolsApi {
  location(): Promise<string>
  list(): Promise<string[]>
  read(name: string): Promise<string>
  write(name: string, text: string): Promise<void>
  remove(name: string): Promise<void>
  choose(): Promise<boolean>
  openDialog(): Promise<{ name: string; text: string } | null>
  exportDialog(name: string, text: string): Promise<string | null>
  onChanged(cb: () => void): () => void
}
