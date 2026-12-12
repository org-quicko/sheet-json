import { z } from "zod"
import {
  type CellValue,
  type FieldDef,
  type TableData,
} from "@sheet-tools/core"
import { ToolError, coerce, fileArg, schemaOpt, sheetArg, index, cellValue } from "./context.ts"
import type { ToolContext } from "./context.ts"

/** Table row tools. A workbook's structure is fixed, so these only change, remove and reorder rows. */
export function registerTableTools({ loadData, schemaFor, getTable, blockDefOf, columnRules, ask, save, check, tool }: ToolContext) {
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
    "workbook_add_rows",
    {
      title: "Add rows",
      description: "Add rows to a table. Each row is an array in column order, or an object keyed by column name (missing columns become null). Values are converted to the column type when schema_file is given, which also returns problems for the new rows.",
      inputSchema: {
        file: fileArg,
        sheet: sheetArg,
        table: z.string(),
        schema_file: schemaOpt,
        rows: z.array(z.union([z.array(cellValue), z.record(cellValue)])).min(1).max(5000),
        at: index.optional().describe("Zero-based row to insert before. Defaults to the end."),
      },
      write: true,
    },
    async ({ file, sheet, table, schema_file, rows, at }) => {
      const data = await loadData(file)
      const t = getTable(data, sheet, table)
      const found = await schemaFor(schema_file)
      const rules = columnRules(t, blockDefOf(found?.def, sheet, table))
      const start = Math.min(at ?? t.rows.length, t.rows.length)
      t.rows.splice(start, 0, ...rows.map((r) => toRow(t, r, rules)))
      await save(file, data)
      return { summary: `${file}: +${rows.length} rows`, result: { added: rows.length, firstNewRow: start, ...(await check(data, sheet, table, start, schema_file)) } }
    },
  )

  tool(
    "workbook_update_rows",
    {
      title: "Update rows",
      description: "Change cells in existing table rows. Each update names a zero-based row and gives values as an object keyed by column name (only those cells change) or a full array in column order.",
      inputSchema: {
        file: fileArg,
        sheet: sheetArg,
        table: z.string(),
        schema_file: schemaOpt,
        updates: z.array(z.object({ row: index, values: z.union([z.record(cellValue), z.array(cellValue)]) })).min(1).max(1000),
      },
      write: true,
    },
    async ({ file, sheet, table, schema_file, updates }) => {
      const data = await loadData(file)
      const t = getTable(data, sheet, table)
      const found = await schemaFor(schema_file)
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
      const report = await check(data, sheet, table, 0, schema_file)
      const problems = report.problems.filter((p) => touched.has(p.row))
      return { summary: `${file}: ${updates.length} rows updated`, result: { updated: updates.length, schema: report.schema, problemCount: problems.length, problems, truncated: report.truncated } }
    },
  )

  tool(
    "workbook_remove_rows",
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

  tool(
    "workbook_move_rows",
    {
      title: "Move rows",
      description: "Reorder a table: move `count` rows starting at zero-based row `from` so the first of them ends up at zero-based row `to`.",
      inputSchema: { file: fileArg, sheet: sheetArg, table: z.string(), from: index, to: index, count: z.number().int().min(1).max(5000).default(1) },
      write: true,
    },
    async ({ file, sheet, table, from, to, count }) => {
      const data = await loadData(file)
      const t = getTable(data, sheet, table)
      if (from + count > t.rows.length) throw new ToolError(`Rows ${from}-${from + count - 1} do not all exist (table has ${t.rows.length} rows).`)
      const moved = t.rows.splice(from, count)
      if (to > t.rows.length) throw new ToolError(`Row ${to} is out of range (after the move the table has ${t.rows.length + count} rows).`)
      t.rows.splice(to, 0, ...moved)
      await save(file, data)
      return { summary: `${file}: moved ${count} rows`, result: { moved: count, from, to } }
    },
  )
}
