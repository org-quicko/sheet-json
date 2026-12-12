import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { createToolContext, type McpHost } from "./tools/context.ts"
import { registerWorkbookTools } from "./tools/workbook-tools.ts"
import { registerSheetTools } from "./tools/sheet-tools.ts"
import { registerTableTools } from "./tools/table-tools.ts"
import { registerListTools } from "./tools/list-tools.ts"
import { registerQueryTools } from "./tools/query-tools.ts"
import { registerSchemaTools } from "./tools/schema-tools.ts"
import { registerImportExportTools } from "./tools/import-export-tools.ts"

export { ToolError, type McpHost } from "./tools/context.ts"

/** Builds the MCP server: file_*, schema_* and data_* tools, grouped by what they work on. */
export function createSheetToolsServer(host: McpHost): McpServer {
  const server = new McpServer({ name: "sheet-tools", version: "0.2.0" })
  const ctx = createToolContext(server, host)
  registerWorkbookTools(ctx)
  registerSheetTools(ctx)
  registerTableTools(ctx)
  registerListTools(ctx)
  registerQueryTools(ctx)
  registerSchemaTools(ctx)
  registerImportExportTools(ctx)
  return server
}
