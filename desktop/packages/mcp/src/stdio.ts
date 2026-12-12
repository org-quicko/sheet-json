#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js"
import { promises as fs } from "node:fs"
import { createSheetToolsServer } from "./server.ts"
import { Workspace } from "./workspace.ts"

/** Usage: sheet-tools-mcp --workspace <folder> [--allow-writes] [--yes] */
const args = process.argv.slice(2)
const flag = (n: string) => args.includes(n)
const value = (n: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined)
const dir = value("--workspace") ?? process.env["SHEET_TOOLS_WORKSPACE"]
if (!dir) {
  console.error("Usage: sheet-tools-mcp --workspace <folder> [--allow-writes] [--yes]")
  process.exit(2)
}
const ws = new Workspace(dir)
await ws.ensure()
const writes = flag("--allow-writes")
// No human is attached to a stdio session, so destructive steps and file system access are refused
// unless the person who started the server passed --yes to approve them up front.
const yes = flag("--yes")
const server = createSheetToolsServer({
  files: ws,
  external: { read: (p) => fs.readFile(p, "utf8"), write: (p, t) => fs.writeFile(p, t, "utf8") },
  writesAllowed: () => writes,
  confirm: async () => yes,
})
await server.connect(new StdioServerTransport())
