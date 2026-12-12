import { fileArg, sheetArg, strictName, index } from "./context.ts"
import type { ToolContext } from "./context.ts"

/** Sheet tools: add, rename and remove sheets of a data file. */
export function registerSheetTools({ loadData, getSheet, unique, ask, save, outline, tool }: ToolContext) {
  tool(
    "data_add_sheet",
    { title: "Add sheet", description: "Add an empty sheet to a data file.", inputSchema: { file: fileArg, name: strictName, at: index.optional().describe("Zero-based position. Defaults to the end.") }, write: true },
    async ({ file, name, at }) => {
      const data = await loadData(file)
      unique(data.sheets.map((s) => s.name), name, "sheet")
      data.sheets.splice(at ?? data.sheets.length, 0, { "@entity": "sheet", name, blocks: [] })
      await save(file, data)
      return { summary: `${file}: +sheet ${name}`, result: outline(data) }
    },
  )

  tool(
    "data_update_sheet",
    { title: "Rename sheet", description: "Rename a sheet.", inputSchema: { file: fileArg, sheet: sheetArg, new_name: strictName }, write: true },
    async ({ file, sheet, new_name }) => {
      const data = await loadData(file)
      const s = getSheet(data, sheet)
      if (new_name !== sheet) unique(data.sheets.map((x) => x.name), new_name, "sheet")
      s.name = new_name
      await save(file, data)
      return { summary: `${file}: ${sheet} → ${new_name}`, result: outline(data) }
    },
  )

  tool(
    "data_remove_sheet",
    { title: "Remove sheet", description: "Remove a sheet and everything in it. Asks for confirmation in the app.", inputSchema: { file: fileArg, sheet: sheetArg }, write: true, destructive: true },
    async ({ file, sheet }) => {
      const data = await loadData(file)
      const s = getSheet(data, sheet)
      await ask(`An MCP client wants to remove sheet "${sheet}" (${s.blocks.length} blocks) from ${file}`)
      data.sheets.splice(data.sheets.indexOf(s), 1)
      await save(file, data)
      return { summary: `${file}: -sheet ${sheet}`, result: outline(data) }
    },
  )
}
