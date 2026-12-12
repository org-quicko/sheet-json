import { isAbsolute, basename } from "node:path"
import { z } from "zod"
import { parseCsv, toCsv } from "../csv.ts"
import { ToolError, coerce, cellText, fileArg, schemaOpt, sheetArg } from "./context.ts"
import type { ToolContext } from "./context.ts"

/** CSV tools. They move rows in and out of tables that already exist; they never create or change the structure. */
export function registerImportExportTools({ host, loadData, schemaFor, getBlock, getTable, blockDefOf, columnRules, ask, save, check, tool }: ToolContext) {
  const absolute = (p: string) => {
    if (!isAbsolute(p)) throw new ToolError(`Use an absolute path, got "${p}".`)
    return p
  }

  tool(
    "workbook_import_csv",
    {
      title: "Import CSV rows into a table",
      description:
        "Read a CSV file from disk into the rows of an existing table. The table's columns are fixed: with has_header the CSV header must name exactly the table's columns (any order), otherwise the CSV must have the same number of columns. Values are converted to the column types when schema_file is given, otherwise numbers, true/false and empty cells are inferred. Always asks for confirmation naming the path.",
      inputSchema: {
        path: z.string().describe("Absolute path of a .csv file"),
        file: fileArg,
        sheet: sheetArg,
        table: z.string(),
        schema_file: schemaOpt,
        has_header: z.boolean().default(true).describe("First CSV row holds column names"),
        mode: z.enum(["append", "replace"]).default("append").describe("replace drops the existing rows first (asks for confirmation when there are any)"),
      },
      write: true,
    },
    async ({ path, file, sheet, table, schema_file, has_header, mode }) => {
      absolute(path)
      await ask(`An MCP client wants to read ${path}`, `Its rows will be added to table "${table}" in ${file}.`)
      const grid = parseCsv(await host.external.read(path))
      if (!grid.length) throw new ToolError("The CSV file is empty.")
      const data = await loadData(file)
      const t = getTable(data, sheet, table)
      let order: number[]
      if (has_header) {
        const names = grid[0]!.map((h) => h.trim())
        const missing = t.header.filter((h) => !names.includes(h))
        const extra = names.filter((n) => !t.header.includes(n))
        if (missing.length || extra.length || names.length !== t.header.length) throw new ToolError(`The CSV columns do not match the table. Table: ${t.header.join(", ")}. CSV: ${names.join(", ")}.`)
        order = t.header.map((h) => names.indexOf(h))
      } else {
        if (grid[0]!.length !== t.header.length) throw new ToolError(`The CSV has ${grid[0]!.length} columns; the table has ${t.header.length} (${t.header.join(", ")}).`)
        order = t.header.map((_, i) => i)
      }
      const body = has_header ? grid.slice(1) : grid
      const rules = columnRules(t, blockDefOf((await schemaFor(schema_file))?.def, sheet, table))
      if (mode === "replace" && t.rows.length) await ask(`An MCP client wants to replace the ${t.rows.length} rows of "${table}" in ${file} with the CSV`)
      const rows = body.map((r) => order.map((src, i) => coerce(r[src] ?? "", rules[i])))
      const start = mode === "replace" ? 0 : t.rows.length
      t.rows = mode === "replace" ? rows : [...t.rows, ...rows]
      await save(file, data)
      return { summary: `imported ${basename(path)} → ${file} › ${table}`, result: { file, sheet, table, imported: rows.length, rows: t.rows.length, ...(await check(data, sheet, table, start, schema_file)) } }
    },
  )

  tool(
    "workbook_export_csv",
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
