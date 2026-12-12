import { z } from "zod"
import {
  type CellValue,
  type FieldDef,
  type TableData,
} from "@sheet-tools/core"
import { ToolError, coerce, fileArg, sheetArg, strictName, index, cellValue } from "./context.ts"
import type { ToolContext } from "./context.ts"

/** Table block tools: add, change and remove tables and their rows. */
export function registerTableTools({ loadData, findSchemaFor, getSheet, getTable, blockDefOf, columnRules, unique, ask, save, check, outline, tool }: ToolContext) {
  tool(
    "data_add_table",
    {
      title: "Add table",
      description: "Add a table block to a sheet, with column names and optional rows (arrays in column order, or objects keyed by column).",
      inputSchema: {
        file: fileArg,
        sheet: sheetArg,
        name: strictName,
        columns: z.array(strictName).min(1).describe("Column names, in order"),
        rows: z.array(z.union([z.array(cellValue), z.record(cellValue)])).max(5000).optional(),
      },
      write: true,
    },
    async ({ file, sheet, name, columns, rows }) => {
      const data = await loadData(file)
      const s = getSheet(data, sheet)
      unique(s.blocks.map((b) => b.name), name, "block")
      unique(columns, columns.find((c, i) => columns.indexOf(c) !== i) ?? "\0", "column")
      const t: TableData = { "@entity": "table", name, header: columns, rows: [] }
      s.blocks.push(t)
      const found = await findSchemaFor(data)
      const rules = columnRules(t, blockDefOf(found?.def, sheet, name))
      for (const r of rows ?? []) t.rows.push(toRow(t, r, rules))
      await save(file, data)
      return { summary: `${file}: +table ${name}`, result: { added: name, rows: t.rows.length, ...(await check(data, sheet, name)) } }
    },
  )

  const toRow = (t: TableData, r: unknown, rules: (FieldDef | undefined)[]): CellValue[] => {
    if (Array.isArray(r)) {
      if (r.length !== t.header.length) throw new ToolError(`Each row needs ${t.header.length} cells (${t.header.join(", ")}); got ${r.length}.`)
      return r.map((v, i) => coerce(v, rules[i]))
    }
    const obj = r as Record<string, unknown>
    const unknown = Object.keys(obj).filter((k) => !t.header.includes(k))
    if (unknown.length) throw new ToolError(`Unknown column(s): ${unknown.join(", ")}. Columns: ${t.header.join(", ")}.`)
    return t.header.map((h, i) => coerce(obj[h], rules[i]))
  }

  tool(
    "data_update_table",
    {
      title: "Update table",
      description: "Rename a table, rename its columns, add columns (existing rows get the default or null) or remove columns. Removing columns asks for confirmation.",
      inputSchema: {
        file: fileArg,
        sheet: sheetArg,
        table: z.string(),
        new_name: strictName.optional(),
        rename_columns: z.record(strictName).optional().describe('Map of old name to new name, e.g. {"amt": "amount"}'),
        add_columns: z.array(z.object({ name: strictName, default: cellValue.optional() })).optional(),
        remove_columns: z.array(z.string()).optional(),
      },
      write: true,
    },
    async ({ file, sheet, table, new_name, rename_columns, add_columns, remove_columns }) => {
      const data = await loadData(file)
      const t = getTable(data, sheet, table)
      const s = getSheet(data, sheet)
      if (new_name && new_name !== table) {
        unique(s.blocks.map((b) => b.name), new_name, "block")
        t.name = new_name
      }
      for (const [from, to] of Object.entries(rename_columns ?? {})) {
        const i = t.header.indexOf(from)
        if (i < 0) throw new ToolError(`No column "${from}". Columns: ${t.header.join(", ")}.`)
        if (to !== from) unique(t.header, to, "column")
        t.header[i] = to
      }
      for (const col of add_columns ?? []) {
        unique(t.header, col.name, "column")
        t.header.push(col.name)
        for (const row of t.rows) row.push((col.default ?? null) as CellValue)
      }
      if (remove_columns?.length) {
        const idx = remove_columns.map((c) => {
          const i = t.header.indexOf(c)
          if (i < 0) throw new ToolError(`No column "${c}". Columns: ${t.header.join(", ")}.`)
          return i
        })
        if (idx.length >= t.header.length) throw new ToolError("A table needs at least one column.")
        await ask(`An MCP client wants to remove column(s) ${remove_columns.join(", ")} from ${table}`, "The values in those columns will be deleted.")
        const keep = t.header.map((_, i) => !idx.includes(i))
        t.header = t.header.filter((_, i) => keep[i])
        t.rows = t.rows.map((row) => row.filter((_, i) => keep[i]))
      }
      await save(file, data)
      return { summary: `${file}: updated table ${table}`, result: { table: t.name, columns: t.header, ...(await check(data, sheet, t.name)) } }
    },
  )

  tool(
    "data_remove_table",
    { title: "Remove table", description: "Remove a table block and its rows. Asks for confirmation in the app.", inputSchema: { file: fileArg, sheet: sheetArg, table: z.string() }, write: true, destructive: true },
    async ({ file, sheet, table }) => {
      const data = await loadData(file)
      const t = getTable(data, sheet, table)
      await ask(`An MCP client wants to remove table "${table}" (${t.rows.length} rows) from ${file}`)
      const s = getSheet(data, sheet)
      s.blocks.splice(s.blocks.indexOf(t), 1)
      await save(file, data)
      return { summary: `${file}: -table ${table}`, result: outline(data) }
    },
  )

  tool(
    "data_add_rows",
    {
      title: "Add rows",
      description: "Add rows to a table. Each row is an array in column order, or an object keyed by column name (missing columns become null). Values are converted to the column type when a schema exists. Returns problems for the new rows.",
      inputSchema: {
        file: fileArg,
        sheet: sheetArg,
        table: z.string(),
        rows: z.array(z.union([z.array(cellValue), z.record(cellValue)])).min(1).max(5000),
        at: index.optional().describe("Zero-based row to insert before. Defaults to the end."),
      },
      write: true,
    },
    async ({ file, sheet, table, rows, at }) => {
      const data = await loadData(file)
      const t = getTable(data, sheet, table)
      const found = await findSchemaFor(data)
      const rules = columnRules(t, blockDefOf(found?.def, sheet, table))
      const start = Math.min(at ?? t.rows.length, t.rows.length)
      t.rows.splice(start, 0, ...rows.map((r) => toRow(t, r, rules)))
      await save(file, data)
      return { summary: `${file}: +${rows.length} rows`, result: { added: rows.length, firstNewRow: start, ...(await check(data, sheet, table, start)) } }
    },
  )

  tool(
    "data_update_rows",
    {
      title: "Update rows",
      description: "Change cells in existing table rows. Each update names a zero-based row and gives values as an object keyed by column name (only those cells change) or a full array in column order.",
      inputSchema: {
        file: fileArg,
        sheet: sheetArg,
        table: z.string(),
        updates: z.array(z.object({ row: index, values: z.union([z.record(cellValue), z.array(cellValue)]) })).min(1).max(1000),
      },
      write: true,
    },
    async ({ file, sheet, table, updates }) => {
      const data = await loadData(file)
      const t = getTable(data, sheet, table)
      const found = await findSchemaFor(data)
      const rules = columnRules(t, blockDefOf(found?.def, sheet, table))
      for (const u of updates) {
        const row = t.rows[u.row]
        if (!row) throw new ToolError(`Row ${u.row} does not exist (table has ${t.rows.length} rows).`)
        if (Array.isArray(u.values)) t.rows[u.row] = toRow(t, u.values, rules)
        else
          for (const [col, v] of Object.entries(u.values)) {
            const i = t.header.indexOf(col)
            if (i < 0) throw new ToolError(`Unknown column "${col}". Columns: ${t.header.join(", ")}.`)
            row[i] = coerce(v, rules[i])
          }
      }
      await save(file, data)
      const touched = new Set(updates.map((u) => u.row))
      const report = await check(data, sheet, table)
      const problems = report.problems.filter((p) => touched.has(p.row))
      return { summary: `${file}: ${updates.length} rows updated`, result: { updated: updates.length, schema: report.schema, problemCount: problems.length, problems, truncated: report.truncated } }
    },
  )

  tool(
    "data_remove_rows",
    { title: "Remove rows", description: "Remove table rows by zero-based index. Asks for confirmation in the app.", inputSchema: { file: fileArg, sheet: sheetArg, table: z.string(), rows: z.array(index).min(1).max(5000) }, write: true, destructive: true },
    async ({ file, sheet, table, rows }) => {
      const data = await loadData(file)
      const t = getTable(data, sheet, table)
      const bad = rows.filter((r) => r >= t.rows.length)
      if (bad.length) throw new ToolError(`Row(s) ${bad.join(", ")} do not exist (table has ${t.rows.length} rows).`)
      const drop = new Set(rows)
      await ask(`An MCP client wants to remove ${drop.size} row(s) from ${table} in ${file}`)
      t.rows = t.rows.filter((_, i) => !drop.has(i))
      await save(file, data)
      return { summary: `${file}: -${drop.size} rows`, result: { removed: drop.size, remaining: t.rows.length } }
    },
  )
}
