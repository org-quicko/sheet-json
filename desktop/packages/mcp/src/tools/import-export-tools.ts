import { isAbsolute, basename } from "node:path"
import { z } from "zod"
import {
  isWorkbookSchema,
  jsonSchemaToWorkbook,
  parseWorkbookDataText,
  stripExt,
  toDataFileName,
  type TableData,
  type WorkbookData,
} from "@sheet-tools/core"
import { parseCsv, toCsv } from "../csv.ts"
import { isSchemaFile, ToolError, coerce, cellText, portable, fileArg, sheetArg, strictName } from "./context.ts"
import type { ToolContext } from "./context.ts"

/** Import and export tools (files outside the workspace, CSV). */
export function registerImportExportTools({ host, loadData, findSchemaFor, getBlock, blockDefOf, columnRules, unique, ask, exists, writeFile, save, check, tool }: ToolContext) {
  const absolute = (p: string) => {
    if (!isAbsolute(p)) throw new ToolError(`Use an absolute path, got "${p}".`)
    return p
  }

  tool(
    "file_import",
    {
      title: "Import workbook from disk",
      description: "Copy a sheet-json data file or schema from anywhere on disk into the workspace. Always asks for confirmation in the app, naming the path. The file is checked before it is saved.",
      inputSchema: { path: z.string().describe("Absolute path of a .json file"), file: z.string().optional().describe("Name to save as in the workspace. Defaults from the workbook name.") },
      write: true,
    },
    async ({ path, file }) => {
      absolute(path)
      await ask(`An MCP client wants to read ${path}`, "Its contents will be copied into your Sheet Tools workspace.")
      const raw = await host.external.read(path)
      let json: unknown
      try {
        json = JSON.parse(raw)
      } catch (e) {
        throw new ToolError(`${path} is not valid JSON: ${(e as Error).message}`)
      }
      const schema = isWorkbookSchema(json)
      let name: string
      if (schema) name = jsonSchemaToWorkbook(json).name
      else name = parseWorkbookDataText(raw).name
      const target = file ?? `${portable(name)}${schema ? ".schema.json" : ".data.json"}`
      if (schema !== isSchemaFile(target)) throw new ToolError(schema ? "A schema must be saved as *.schema.json." : "Data files must not end in .schema.json.")
      await writeFile(target, JSON.stringify(json, null, 2) + "\n")
      return { summary: `imported ${basename(path)} as ${target}`, result: { file: target, kind: schema ? "schema" : "data", workbook: name } }
    },
  )

  tool(
    "file_export",
    {
      title: "Export workbook to disk",
      description: "Write a workspace data file or schema to a path on disk. Always asks for confirmation in the app, naming the path (an existing file there is replaced).",
      inputSchema: { file: z.string(), path: z.string().describe("Absolute destination path, e.g. /Users/me/report.json") },
      write: true,
    },
    async ({ file, path }) => {
      absolute(path)
      const raw = await host.files.read(file)
      await ask(`An MCP client wants to write ${path}`, `A copy of ${file} will be saved there. An existing file at that path is replaced.`)
      await host.external.write(path, raw)
      return { summary: `exported ${file} to ${path}`, result: { exported: file, path } }
    },
  )

  tool(
    "data_import_csv",
    {
      title: "Import CSV as a table",
      description:
        "Read a CSV file from disk into a table block. Creates the data file and sheet if they do not exist. Values are converted to the column types when a schema exists, otherwise numbers, true/false and empty cells are inferred. Always asks for confirmation naming the path.",
      inputSchema: {
        path: z.string().describe("Absolute path of a .csv file"),
        file: fileArg,
        sheet: sheetArg,
        table: strictName,
        has_header: z.boolean().default(true).describe("First row holds column names. Otherwise columns are named column_1, column_2 …"),
        replace: z.boolean().default(false).describe("Replace the table if it already exists (asks for confirmation)"),
      },
      write: true,
    },
    async ({ path, file: given, sheet, table, has_header, replace }) => {
      absolute(path)
      if (isSchemaFile(given)) throw new ToolError("file must be a data file (not *.schema.json)")
      const file = toDataFileName(given)
      await ask(`An MCP client wants to read ${path}`, `It will be imported as table "${table}" in ${file}.`)
      const grid = parseCsv(await host.external.read(path))
      if (!grid.length) throw new ToolError("The CSV file is empty.")
      const header = has_header ? grid[0]!.map((h, i) => h.trim() || `column_${i + 1}`) : grid[0]!.map((_, i) => `column_${i + 1}`)
      unique(header, header.find((h, i) => header.indexOf(h) !== i) ?? "\0", "column")
      const body = has_header ? grid.slice(1) : grid
      const data: WorkbookData = (await exists(file)) ? await loadData(file) : { "@entity": "workbook", name: stripExt(file), sheets: [] }
      let s = data.sheets.find((x) => x.name === sheet)
      if (!s) data.sheets.push((s = { "@entity": "sheet", name: sheet, blocks: [] }))
      const old = s.blocks.findIndex((b) => b.name === table)
      if (old >= 0) {
        if (!replace) throw new ToolError(`Block "${table}" already exists in sheet "${sheet}". Pass replace: true to replace it.`)
        await ask(`An MCP client wants to replace "${table}" in ${file} with the CSV`)
      }
      const t: TableData = { "@entity": "table", name: table, header, rows: [] }
      if (old >= 0) s.blocks[old] = t
      else s.blocks.push(t)
      const found = await findSchemaFor(data)
      const rules = columnRules(t, blockDefOf(found?.def, sheet, table))
      t.rows = body.map((r) => header.map((_, i) => coerce(r[i] ?? "", rules[i])))
      await save(file, data)
      return { summary: `imported ${basename(path)} → ${file} › ${table}`, result: { file, sheet, table, columns: header, rows: t.rows.length, ...(await check(data, sheet, table)) } }
    },
  )

  tool(
    "data_export_csv",
    {
      title: "Export block as CSV",
      description: "Write a table (or a list as key,value rows) to a CSV file on disk. Always asks for confirmation naming the path (an existing file there is replaced).",
      inputSchema: { file: fileArg, sheet: sheetArg, block: z.string(), path: z.string().describe("Absolute destination path, e.g. /Users/me/payments.csv") },
      write: true,
    },
    async ({ file, sheet, block, path }) => {
      absolute(path)
      const b = getBlock(await loadData(file), sheet, block)
      const rows =
        b["@entity"] === "table"
          ? [b.header, ...b.rows.map((r) => r.map(cellText))]
          : [["key", "value"], ...b.items.flatMap((item) => Object.entries(item).map(([k, v]) => [k, cellText(v)]))]
      await ask(`An MCP client wants to write ${path}`, `“${block}” from ${file} will be saved as CSV. An existing file at that path is replaced.`)
      await host.external.write(path, toCsv(rows))
      return { summary: `exported ${block} to ${path}`, result: { path, rows: rows.length - 1 } }
    },
  )
}
