#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js"
import { createSheetToolsServer } from "./server.ts"
import { Workspace } from "./workspace.ts"

/** Usage: sheet-tools-mcp --workspace <folder> [--allow-writes] */
const args = process.argv.slice(2)
const flag = (n: string) => args.includes(n)
const value = (n: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined)
const dir = value("--workspace") ?? process.env["SHEET_TOOLS_WORKSPACE"]
if (!dir) {
  console.error("Usage: sheet-tools-mcp --workspace <folder> [--allow-writes]")
  process.exit(2)
}
const ws = new Workspace(dir)
await ws.ensure()
const writes = flag("--allow-writes")
const server = createSheetToolsServer({
  files: ws,
  writesAllowed: () => writes,
  // No human is attached to a stdio session, so overwriting is refused rather than assumed.
  confirmOverwrite: async () => false,
})
await server.connect(new StdioServerTransport())
