import { z } from "zod"
import {
  createEmptyData,
  stripExt,
  toDataFileName,
  type WorkbookData,
} from "@sheet-tools/core"
import { isSchemaFile, ToolError, fileArg, strictName } from "./context.ts"
import type { ToolContext } from "./context.ts"

/** Workbook-level tools: list, read, create, update and delete workbooks. */
export function registerWorkbookTools({ host, loadData, loadSchemaFile, ask, exists, writeFile, save, outline, tool }: ToolContext) {
  tool(
    "file_list",
    { title: "List workbooks", description: "List the schema (*.schema.json) and data (*.data.json) files in the Sheet Tools workspace, each with its workbook name and an outline.", inputSchema: {} },
    async () => {
      const files = await host.files.list()
      const out = []
      for (const file of files) {
        try {
          if (isSchemaFile(file)) {
            const def = await loadSchemaFile(file)
            out.push({ file, kind: "schema", workbook: def.name, sheets: def.sheets.map((s) => ({ name: s.name, blocks: s.blocks.map((b) => ({ name: b.name, kind: b.kind })) })) })
          } else out.push({ file, kind: "data", ...outline(await loadData(file)) })
        } catch (e) {
          out.push({ file, kind: "unreadable", error: (e as Error).message })
        }
      }
      return { summary: `${files.length} files`, result: out }
    },
  )

  tool(
    "data_get_workbook",
    { title: "Get workbook", description: "Outline of one data file: sheets, blocks, table columns and row or item counts. Use data_read_block to see the data.", inputSchema: { file: fileArg } },
    async ({ file }) => ({ summary: file, result: outline(await loadData(file)) }),
  )

  tool(
    "data_create_workbook",
    {
      title: "Create workbook",
      description: "Create a data file. Give schema_file to create it from a schema (headers and empty blocks), otherwise it starts with the sheet names you list (or none). Asks for confirmation before overwriting.",
      inputSchema: {
        file: fileArg.optional().describe("New data file name, saved as *.data.json. Defaults to the schema's name prefix (report.schema.json → report.data.json)."),
        name: strictName.optional().describe("Workbook name. Defaults to the file name without its extension."),
        sheets: z.array(strictName).optional().describe("Empty sheets to create (ignored with schema_file)"),
        schema_file: z.string().optional().describe("Schema file to create the data from"),
      },
      write: true,
    },
    async ({ file: givenName, name, sheets, schema_file }) => {
      const given = givenName ?? (schema_file ? `${stripExt(schema_file)}.data.json` : undefined)
      if (!given) throw new ToolError("Give file, or schema_file to reuse its name.")
      if (isSchemaFile(given)) throw new ToolError("file must be a data file (not *.schema.json)")
      const file = toDataFileName(given)
      let data: WorkbookData
      if (schema_file) {
        const def = await loadSchemaFile(schema_file)
        data = createEmptyData(def) as WorkbookData
        if (name) data.name = name
      } else {
        data = { "@entity": "workbook", name: name ?? stripExt(file), sheets: (sheets ?? []).map((s) => ({ "@entity": "sheet" as const, name: s, blocks: [] })) }
      }
      await writeFile(file, JSON.stringify(data, null, 2) + "\n")
      return { summary: `created ${file}`, result: { file, ...outline(data) } }
    },
  )

  tool(
    "data_update_workbook",
    { title: "Rename workbook", description: "Change the workbook name inside a data file. The name links the file to its schema, so rename the schema's workbook too.", inputSchema: { file: fileArg, new_name: strictName }, write: true },
    async ({ file, new_name }) => {
      const data = await loadData(file)
      const old = data.name
      data.name = new_name
      await save(file, data)
      return { summary: `${file}: ${old} → ${new_name}`, result: { file, workbook: new_name } }
    },
  )

  tool(
    "file_delete",
    { title: "Delete file", description: "Delete a data or schema file from the workspace. Always asks for confirmation in the app.", inputSchema: { file: z.string() }, write: true, destructive: true },
    async ({ file }) => {
      if (!(await exists(file))) throw new ToolError(`No file ${file}.`)
      await ask(`An MCP client wants to delete ${file}`, "This cannot be undone.")
      await host.files.remove(file)
      return { summary: `deleted ${file}`, result: { deleted: file } }
    },
  )
}
