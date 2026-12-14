import { z } from "zod"
import { basename } from "node:path"
import { createEmptyData, isWorkbookSchema, jsonSchemaToWorkbook, parseWorkbookDataText, stripExt, toDataFileName, type WorkbookData } from "@sheet-tools/core"
import { isPath, ToolError, fileArg } from "./context.ts"
import type { ToolContext } from "./context.ts"

/** File tools (list, open, save as, delete) and the two workbook-level tools: get and create. */
export function registerWorkbookTools({ host, loadData, loadSchemaFile, ask, exists, readText, writeFile, outline, tool }: ToolContext) {
  const describeFile = async (file: string) => {
    const json = JSON.parse(await readText(file))
    if (isWorkbookSchema(json)) {
      const def = jsonSchemaToWorkbook(json)
      return { file, kind: "schema", workbook: def.name, sheets: def.sheets.map((s) => ({ name: s.name, blocks: s.blocks.map((b) => ({ name: b.name, kind: b.kind })) })) }
    }
    return { file, kind: "workbook", ...outline(parseWorkbookDataText(JSON.stringify(json))) }
  }

  tool(
    "file_list",
    { title: "List files", description: "List the schemas and workbooks in the Sheet Tools workspace, each with its kind (told from its content, not its name) and an outline.", inputSchema: {} },
    async () => {
      const files = await host.files.list()
      const out = []
      for (const file of files) {
        try {
          out.push(await describeFile(file))
        } catch (e) {
          out.push({ file, kind: "unreadable", error: (e as Error).message })
        }
      }
      return { summary: `${files.length} files`, result: out }
    },
  )

  tool(
    "file_open",
    {
      title: "Open file from disk",
      description:
        "Open a schema or workbook (.json) from anywhere on disk, in place: nothing is copied into the workspace. Asks for confirmation naming the path, then returns its kind and outline. Use the same absolute path as `file` in the other tools to read and edit it; edits are saved back to that file.",
      inputSchema: { path: z.string().describe("Absolute path of a .json file") },
    },
    async ({ path }) => {
      if (!isPath(path)) throw new ToolError(`Use an absolute path, got "${path}".`)
      if (!path.toLowerCase().endsWith(".json")) throw new ToolError("Only .json files can be opened.")
      try {
        return { summary: `opened ${basename(path)}`, result: await describeFile(path) }
      } catch (e) {
        if (e instanceof ToolError) throw e
        throw new ToolError(`${path} is not a sheet-json schema or workbook: ${(e as Error).message}`)
      }
    },
  )

  tool(
    "file_save_as",
    {
      title: "Save file as",
      description: "Copy a schema or workbook to a new path on disk or into the workspace. The original stays where it is. Asks for confirmation naming the destination (an existing file there is replaced).",
      inputSchema: { file: z.string().describe("Source: a workspace name or an absolute path"), to: z.string().describe("Destination: a .json workspace name or an absolute path") },
      write: true,
    },
    async ({ file, to }) => {
      if (!to.toLowerCase().endsWith(".json")) throw new ToolError("Only .json files can be saved.")
      const raw = await readText(file)
      await writeFile(to, raw)
      return { summary: `saved ${file} as ${to}`, result: { from: file, to } }
    },
  )

  tool(
    "file_delete",
    { title: "Delete file", description: "Delete a schema or workbook from the workspace. Files opened from disk are never deleted by the tools. Always asks for confirmation in the app.", inputSchema: { file: z.string() }, write: true, destructive: true },
    async ({ file }) => {
      if (isPath(file)) throw new ToolError("Only files in the workspace can be deleted.")
      if (!(await exists(file))) throw new ToolError(`No file ${file}.`)
      await ask(`An MCP client wants to delete ${file}`, "This cannot be undone.")
      await host.files.remove(file)
      return { summary: `deleted ${file}`, result: { deleted: file } }
    },
  )

  tool(
    "workbook_get",
    { title: "Get workbook", description: "Outline of one workbook: sheets, blocks, table columns and row or item counts. Use workbook_read_block to see the data.", inputSchema: { file: fileArg } },
    async ({ file }) => ({ summary: file, result: outline(await loadData(file)) }),
  )

  tool(
    "workbook_create",
    {
      title: "Create workbook from a schema",
      description:
        "Create an empty workbook from a schema: its sheets, tables (headers only) and lists, with no rows. This is the only way to make a workbook; its structure is fixed by the schema from then on, and afterwards the two files are not linked. Asks for confirmation before overwriting.",
      inputSchema: {
        schema_file: z.string().describe("Schema to copy the structure from (workspace name or absolute path)"),
        file: fileArg.optional().describe("Where to save the workbook. Defaults to the schema's name with .data.json, in the workspace."),
      },
      write: true,
    },
    async ({ schema_file, file: given }) => {
      const def = await loadSchemaFile(schema_file)
      if (given?.endsWith(".schema.json")) throw new ToolError("file must be a workbook name, not *.schema.json.")
      const file = toDataFileName(given ?? stripExt(basename(schema_file)))
      const data = createEmptyData(def) as WorkbookData
      await writeFile(file, JSON.stringify(data, null, 2) + "\n")
      return { summary: `created ${file}`, result: { file, ...outline(data) } }
    },
  )
}
