import { isAbsolute, basename } from "node:path"
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import {
  createEmptyData,
  inferWorkbookDef,
  isWorkbookSchema,
  jsonSchemaToWorkbook,
  parseWorkbookDataText,
  stripExt,
  toDataFileName,
  validateWorkbook,
  workbookToJsonSchemaText,
  type BlockData,
  type BlockDef,
  type CellIssue,
  type CellValue,
  type FieldDef,
  type ListData,
  type SheetData,
  type TableData,
  type WorkbookData,
  type WorkbookDef,
} from "@sheet-tools/core"
import { parseCsv, toCsv } from "./csv.ts"

/** What the MCP server needs from whoever hosts it (the desktop app, or the stdio CLI). */
export interface McpHost {
  /** The workspace folder: bare file names only: *.schema.json for schemas, *.data.json for data (plain *.json is read as data). */
  files: { list(): Promise<string[]>; read(name: string): Promise<string>; write(name: string, text: string): Promise<void>; remove(name: string): Promise<void> }
  /** Files elsewhere on disk, by absolute path. Only used after `confirm` approves the exact path. */
  external: { read(path: string): Promise<string>; write(path: string, text: string): Promise<void> }
  /** Whether tools that change files may run. */
  writesAllowed(): boolean
  /** Ask a human before something destructive or outside the workspace. Resolve false to refuse. */
  confirm(message: string, detail?: string): Promise<boolean>
  /** Called after every tool call, for the activity log. */
  onActivity?(entry: { tool: string; ok: boolean; summary: string }): void
}

const isSchemaFile = (f: string) => f.endsWith(".schema.json")

export class ToolError extends Error {}

function text(value: unknown) {
  return { content: [{ type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }] }
}

/** Turns text into the value a column or item expects. Without a rule it infers numbers, booleans and null. */
function coerce(value: unknown, rule?: FieldDef): CellValue {
  if (typeof value !== "string") return (value ?? null) as CellValue
  const t = value.trim()
  if (!rule) {
    if (t === "") return null
    if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t)
    if (t === "true" || t === "false") return t === "true"
    return value
  }
  if (t === "") return rule.required ? value : null
  if ((rule.type === "number" || rule.type === "integer") && Number.isFinite(Number(t))) return Number(t)
  if (rule.type === "boolean" && (t === "true" || t === "false")) return t === "true"
  return value
}

const cellText = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v))
const portable = (n: string) => n.replace(/[^A-Za-z0-9._-]+/g, "_")

/** Tools come in three groups, shown in their prefix: file_* (workspace files), schema_* (schema definitions) and data_* (data documents). */
const GROUPS: Record<string, string> = { file: "Files: ", schema: "Schema: ", data: "Data: " }

const fileArg = z.string().describe("Data file in the workspace, e.g. report.data.json")
const sheetArg = z.string().describe("Sheet name")
const strictName = z.string().trim().min(1).max(200)
const index = z.number().int().min(0)
const cellValue = z.unknown().describe("A string, number, boolean, null, object or array")

export function createSheetToolsServer(host: McpHost): McpServer {
  const server = new McpServer({ name: "sheet-tools", version: "0.2.0" })

  // ---------- helpers ----------
  const loadData = async (file: string): Promise<WorkbookData> => {
    if (isSchemaFile(file)) throw new ToolError(`${file} is a schema, not a data file. Use schema_get.`)
    return parseWorkbookDataText(await host.files.read(file))
  }
  const loadSchemaFile = async (file: string): Promise<WorkbookDef> => jsonSchemaToWorkbook(JSON.parse(await host.files.read(file)))
  const findSchemaFor = async (data: WorkbookData, schemaFile?: string): Promise<{ file: string; def: WorkbookDef } | undefined> => {
    const candidates = schemaFile ? [schemaFile] : (await host.files.list()).filter(isSchemaFile)
    for (const f of candidates) {
      try {
        const def = await loadSchemaFile(f)
        if (def.name === data.name) return { file: f, def }
      } catch (e) {
        if (schemaFile) throw e
      }
    }
    return undefined
  }
  const getSheet = (data: WorkbookData, name: string): SheetData => {
    const s = data.sheets.find((x) => x.name === name)
    if (!s) throw new ToolError(`No sheet "${name}". Sheets: ${data.sheets.map((x) => x.name).join(", ") || "(none)"}.`)
    return s
  }
  const getBlock = (data: WorkbookData, sheet: string, block: string): BlockData => {
    const s = getSheet(data, sheet)
    const b = s.blocks.find((x) => x.name === block)
    if (!b) throw new ToolError(`No block "${block}" in sheet "${sheet}". Blocks: ${s.blocks.map((x) => x.name).join(", ") || "(none)"}.`)
    return b
  }
  const getTable = (data: WorkbookData, sheet: string, name: string): TableData => {
    const b = getBlock(data, sheet, name)
    if (b["@entity"] !== "table") throw new ToolError(`"${name}" is a list block, not a table.`)
    return b
  }
  const getList = (data: WorkbookData, sheet: string, name: string): ListData => {
    const b = getBlock(data, sheet, name)
    if (b["@entity"] !== "list") throw new ToolError(`"${name}" is a table block, not a list.`)
    return b
  }
  const blockDefOf = (def: WorkbookDef | undefined, sheet: string, block: string): BlockDef | undefined => def?.sheets.find((s) => s.name === sheet)?.blocks.find((b) => b.name === block)
  const columnRules = (t: TableData, def?: BlockDef): (FieldDef | undefined)[] => t.header.map((h) => (def?.kind === "table" ? def.columns.find((c) => c.name === h) : undefined))
  const itemRule = (key: string, def?: BlockDef) => (def?.kind === "list" ? def.items.find((i) => i.name === key) : undefined)
  const unique = (names: string[], name: string, what: string) => {
    if (names.includes(name)) throw new ToolError(`A ${what} named "${name}" already exists.`)
  }
  const requireWrites = () => {
    if (!host.writesAllowed()) throw new ToolError("Writes are disabled. Turn on “Allow MCP writes” in Sheet Tools to let tools change files.")
  }
  const ask = async (message: string, detail?: string) => {
    if (!(await host.confirm(message, detail))) throw new ToolError(`Declined: ${message}`)
  }
  const exists = async (file: string) => (await host.files.list()).includes(file)
  const writeFile = async (file: string, content: string, overwrite = false) => {
    if (!overwrite && (await exists(file))) await ask(`An MCP client wants to overwrite ${file}`, "The existing file will be replaced.")
    await host.files.write(file, content)
  }
  const save = (file: string, data: WorkbookData) => host.files.write(file, JSON.stringify(data, null, 2) + "\n")
  const issuesOut = (issues: CellIssue[], limit = 100) => ({
    problemCount: issues.length,
    problems: issues.slice(0, limit).map((i) => ({ sheet: i.sheet, block: i.block, row: i.row, column: i.field ?? i.col, message: i.message })),
    truncated: issues.length > limit,
  })
  /** Problems in one block (optionally from a row on), when a schema for the workbook exists. */
  const check = async (data: WorkbookData, sheet: string, block: string, fromRow = 0) => {
    const found = await findSchemaFor(data)
    const issues = found ? validateWorkbook(data, found.def).filter((i) => i.sheet === sheet && i.block === block && i.row >= fromRow) : []
    return { schema: found?.file ?? null, ...issuesOut(issues) }
  }
  const outline = (data: WorkbookData) => ({
    workbook: data.name,
    sheets: data.sheets.map((s) => ({
      name: s.name,
      blocks: s.blocks.map((b) => (b["@entity"] === "table" ? { name: b.name, kind: "table", columns: b.header, rows: b.rows.length } : { name: b.name, kind: "list", items: b.items.length })),
    })),
  })

  /** Registers a tool: logs activity, gates writes, and turns thrown errors into MCP tool errors. */
  const tool = <S extends z.ZodRawShape>(
    name: string,
    config: { title: string; description: string; inputSchema: S; write?: boolean; destructive?: boolean },
    handler: (args: z.objectOutputType<S, z.ZodTypeAny>) => Promise<{ summary: string; result: unknown }>,
  ) => {
    server.registerTool(
      name,
      {
        title: `${GROUPS[name.split("_")[0]!] ?? ""}${config.title}`,
        description: `[${name.split("_")[0]}] ${config.description}`,
        inputSchema: config.inputSchema,
        annotations: { readOnlyHint: !config.write, destructiveHint: !!config.destructive, openWorldHint: false },
      },
      (async (args: z.objectOutputType<S, z.ZodTypeAny>) => {
        try {
          if (config.write) requireWrites()
          const { summary, result } = await handler(args)
          host.onActivity?.({ tool: name, ok: true, summary })
          return text(result)
        } catch (e) {
          const message = (e as Error).message
          host.onActivity?.({ tool: name, ok: false, summary: message })
          return { ...text(message), isError: true }
        }
      }) as never,
    )
  }

  // ---------- workbooks and files ----------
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

  // ---------- sheets ----------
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

  // ---------- table blocks ----------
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

  // ---------- list blocks ----------
  const toItem = (r: unknown, def?: BlockDef): Record<string, CellValue> => {
    if (typeof r !== "object" || r === null || Array.isArray(r)) throw new ToolError('List items must be objects like {"currency": "INR"}.')
    return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, coerce(v, itemRule(k, def))]))
  }

  tool(
    "data_add_list",
    {
      title: "Add list",
      description: 'Add a list block (key/value items) to a sheet. Items are objects like {"currency": "INR"}.',
      inputSchema: { file: fileArg, sheet: sheetArg, name: strictName, items: z.array(z.record(cellValue)).max(5000).optional() },
      write: true,
    },
    async ({ file, sheet, name, items }) => {
      const data = await loadData(file)
      const s = getSheet(data, sheet)
      unique(s.blocks.map((b) => b.name), name, "block")
      const l: ListData = { "@entity": "list", name, items: [] }
      s.blocks.push(l)
      const found = await findSchemaFor(data)
      const def = blockDefOf(found?.def, sheet, name)
      l.items = (items ?? []).map((i) => toItem(i, def))
      await save(file, data)
      return { summary: `${file}: +list ${name}`, result: { added: name, items: l.items.length, ...(await check(data, sheet, name)) } }
    },
  )

  tool(
    "data_update_list",
    { title: "Rename list", description: "Rename a list block.", inputSchema: { file: fileArg, sheet: sheetArg, list: z.string(), new_name: strictName }, write: true },
    async ({ file, sheet, list, new_name }) => {
      const data = await loadData(file)
      const l = getList(data, sheet, list)
      if (new_name !== list) unique(getSheet(data, sheet).blocks.map((b) => b.name), new_name, "block")
      l.name = new_name
      await save(file, data)
      return { summary: `${file}: ${list} → ${new_name}`, result: outline(data) }
    },
  )

  tool(
    "data_remove_list",
    { title: "Remove list", description: "Remove a list block and its items. Asks for confirmation in the app.", inputSchema: { file: fileArg, sheet: sheetArg, list: z.string() }, write: true, destructive: true },
    async ({ file, sheet, list }) => {
      const data = await loadData(file)
      const l = getList(data, sheet, list)
      await ask(`An MCP client wants to remove list "${list}" (${l.items.length} items) from ${file}`)
      const s = getSheet(data, sheet)
      s.blocks.splice(s.blocks.indexOf(l), 1)
      await save(file, data)
      return { summary: `${file}: -list ${list}`, result: outline(data) }
    },
  )

  tool(
    "data_add_items",
    {
      title: "Add items",
      description: 'Add items to a list block. Each item is an object like {"currency": "INR"}.',
      inputSchema: { file: fileArg, sheet: sheetArg, list: z.string(), items: z.array(z.record(cellValue)).min(1).max(5000), at: index.optional().describe("Zero-based position. Defaults to the end.") },
      write: true,
    },
    async ({ file, sheet, list, items, at }) => {
      const data = await loadData(file)
      const l = getList(data, sheet, list)
      const found = await findSchemaFor(data)
      const def = blockDefOf(found?.def, sheet, list)
      const start = Math.min(at ?? l.items.length, l.items.length)
      l.items.splice(start, 0, ...items.map((i) => toItem(i, def)))
      await save(file, data)
      return { summary: `${file}: +${items.length} items`, result: { added: items.length, firstNewItem: start, ...(await check(data, sheet, list, start)) } }
    },
  )

  tool(
    "data_update_items",
    {
      title: "Update items",
      description: "Change existing list items by zero-based index: set a new key, a new value, or both.",
      inputSchema: { file: fileArg, sheet: sheetArg, list: z.string(), updates: z.array(z.object({ index, key: strictName.optional(), value: cellValue.optional() })).min(1).max(1000) },
      write: true,
    },
    async ({ file, sheet, list, updates }) => {
      const data = await loadData(file)
      const l = getList(data, sheet, list)
      const found = await findSchemaFor(data)
      const def = blockDefOf(found?.def, sheet, list)
      for (const u of updates) {
        const item = l.items[u.index]
        if (!item) throw new ToolError(`Item ${u.index} does not exist (list has ${l.items.length} items).`)
        const [oldKey, oldValue] = Object.entries(item)[0] ?? ["", null]
        const key = u.key ?? oldKey
        l.items[u.index] = { [key]: "value" in u && u.value !== undefined ? coerce(u.value, itemRule(key, def)) : (oldValue as CellValue) }
      }
      await save(file, data)
      return { summary: `${file}: ${updates.length} items updated`, result: { updated: updates.length, ...(await check(data, sheet, list)) } }
    },
  )

  tool(
    "data_remove_items",
    { title: "Remove items", description: "Remove list items by zero-based index. Asks for confirmation in the app.", inputSchema: { file: fileArg, sheet: sheetArg, list: z.string(), items: z.array(index).min(1).max(5000) }, write: true, destructive: true },
    async ({ file, sheet, list, items }) => {
      const data = await loadData(file)
      const l = getList(data, sheet, list)
      const bad = items.filter((i) => i >= l.items.length)
      if (bad.length) throw new ToolError(`Item(s) ${bad.join(", ")} do not exist (list has ${l.items.length} items).`)
      const drop = new Set(items)
      await ask(`An MCP client wants to remove ${drop.size} item(s) from ${list} in ${file}`)
      l.items = l.items.filter((_, i) => !drop.has(i))
      await save(file, data)
      return { summary: `${file}: -${drop.size} items`, result: { removed: drop.size, remaining: l.items.length } }
    },
  )

  // ---------- read, find, validate ----------
  tool(
    "data_read_block",
    {
      title: "Read block",
      description: "Read a table (header and rows) or a list (items) from a data file, with paging. Rows and items are zero-based.",
      inputSchema: { file: fileArg, sheet: sheetArg, block: z.string(), offset: index.default(0), limit: z.number().int().min(1).max(500).default(50) },
    },
    async ({ file, sheet, block, offset, limit }) => {
      const b = getBlock(await loadData(file), sheet, block)
      const total = b["@entity"] === "table" ? b.rows.length : b.items.length
      const slice = b["@entity"] === "table" ? { header: b.header, rows: b.rows.slice(offset, offset + limit) } : { items: b.items.slice(offset, offset + limit) }
      return { summary: `${file} › ${sheet} › ${block}`, result: { kind: b["@entity"], total, offset, ...slice } }
    },
  )

  tool(
    "data_find",
    {
      title: "Find",
      description:
        "Search data files for sheets, blocks, column names, list keys and cell or item values. Searches every data file unless file is given; sheet, block and column narrow it. Returns locations (zero-based row or item index).",
      inputSchema: {
        query: z.string().min(1).max(200),
        mode: z.enum(["contains", "equals", "regex"]).default("contains"),
        case_sensitive: z.boolean().default(false),
        file: z.string().optional(),
        sheet: z.string().optional(),
        block: z.string().optional(),
        column: z.string().optional().describe("Only cells in this table column, or list items with this key"),
        limit: z.number().int().min(1).max(500).default(50),
      },
    },
    async ({ query, mode, case_sensitive, file, sheet, block, column, limit }) => {
      let test: (s: string) => boolean
      if (mode === "regex") {
        let re: RegExp
        try {
          re = new RegExp(query, case_sensitive ? "" : "i")
        } catch (e) {
          throw new ToolError(`Invalid regular expression: ${(e as Error).message}`)
        }
        test = (s) => re.test(s)
      } else {
        const q = case_sensitive ? query : query.toLowerCase()
        test = (s) => {
          const v = case_sensitive ? s : s.toLowerCase()
          return mode === "equals" ? v === q : v.includes(q)
        }
      }
      const files = file ? [file] : (await host.files.list()).filter((f) => !isSchemaFile(f))
      const matches: Record<string, unknown>[] = []
      let total = 0
      const hit = (m: Record<string, unknown>) => {
        total++
        if (matches.length < limit) matches.push(m)
      }
      for (const f of files) {
        let data: WorkbookData
        try {
          data = await loadData(f)
        } catch (e) {
          if (file) throw e
          continue
        }
        for (const s of data.sheets) {
          if (sheet && s.name !== sheet) continue
          if (!block && !column && test(s.name)) hit({ file: f, sheet: s.name, match: "sheet", value: s.name })
          for (const b of s.blocks) {
            if (block && b.name !== block) continue
            if (!column && test(b.name)) hit({ file: f, sheet: s.name, block: b.name, match: b["@entity"], value: b.name })
            if (b["@entity"] === "table") {
              b.header.forEach((h, ci) => {
                if ((!column || h === column) && !column && test(h)) hit({ file: f, sheet: s.name, block: b.name, match: "column", column: h })
                if (column && h !== column) return
                b.rows.forEach((row, ri) => {
                  const v = cellText(row[ci])
                  if (test(v)) hit({ file: f, sheet: s.name, block: b.name, match: "cell", row: ri, column: h, value: row[ci] })
                })
              })
            } else {
              b.items.forEach((item, ii) => {
                for (const [k, v] of Object.entries(item)) {
                  if (column && k !== column) continue
                  if (!column && test(k)) hit({ file: f, sheet: s.name, block: b.name, match: "key", item: ii, key: k })
                  if (test(cellText(v))) hit({ file: f, sheet: s.name, block: b.name, match: "value", item: ii, key: k, value: v })
                }
              })
            }
          }
        }
      }
      return { summary: `“${query}”: ${total} matches`, result: { total, truncated: total > matches.length, matches } }
    },
  )

  tool(
    "data_validate",
    {
      title: "Validate data",
      description: "Validate a data file against the schema whose workbook name matches (or an explicit schema file). Returns cell-level problems.",
      inputSchema: { file: fileArg, schema_file: z.string().optional() },
    },
    async ({ file, schema_file }) => {
      const data = await loadData(file)
      const found = await findSchemaFor(data, schema_file)
      if (!found) throw new ToolError(`No schema found for workbook "${data.name}". Create one with schema_create.`)
      const issues = validateWorkbook(data, found.def)
      return { summary: `${file}: ${issues.length} problems`, result: { schema: found.file, ...issuesOut(issues) } }
    },
  )

  // ---------- schema tools ----------
  const requireSchemaName = (file: string) => {
    if (!isSchemaFile(file)) throw new ToolError("Use a schema file name ending in .schema.json.")
  }
  const saveDef = (file: string, def: WorkbookDef) => host.files.write(file, workbookToJsonSchemaText(def) + "\n")
  const schemaOutline = (def: WorkbookDef) => ({
    workbook: def.name,
    description: def.description,
    sheets: def.sheets.map((s) => ({
      name: s.name,
      blocks: s.blocks.map((b) => ({ name: b.name, kind: b.kind, fields: (b.kind === "table" ? b.columns : b.items).map(fieldOut) })),
    })),
  })
  const fieldOut = (f: FieldDef) => ({
    name: f.name,
    type: f.type,
    ...(f.required ? { required: true } : {}),
    ...(f.format ? { format: f.format } : {}),
    ...(f.description ? { description: f.description } : {}),
    ...(f.pattern ? { pattern: f.pattern } : {}),
    ...(f.minLength !== undefined ? { min_length: f.minLength } : {}),
    ...(f.maxLength !== undefined ? { max_length: f.maxLength } : {}),
    ...(f.minimum !== undefined ? { minimum: f.minimum } : {}),
    ...(f.maximum !== undefined ? { maximum: f.maximum } : {}),
    ...(f.enum ? { enum: f.enum } : {}),
    ...(f.examples ? { examples: f.examples } : {}),
  })
  const getSDef = (def: WorkbookDef, sheet: string) => {
    const s = def.sheets.find((x) => x.name === sheet)
    if (!s) throw new ToolError(`No sheet "${sheet}" in the schema. Sheets: ${def.sheets.map((x) => x.name).join(", ") || "(none)"}.`)
    return s
  }
  const getSBlock = (def: WorkbookDef, sheet: string, name: string, kind: "table" | "list") => {
    const b = getSDef(def, sheet).blocks.find((x) => x.name === name)
    if (!b) throw new ToolError(`No ${kind} "${name}" in sheet "${sheet}" of the schema.`)
    if (b.kind !== kind) throw new ToolError(`"${name}" is a ${b.kind}, not a ${kind}.`)
    return b
  }
  const fieldsOf = (b: BlockDef) => (b.kind === "table" ? b.columns : b.items)

  const fieldShape = z.object({
    name: strictName,
    type: z.enum(["string", "number", "integer", "boolean", "object", "array"]).default("string"),
    required: z.boolean().optional().describe("The value must be filled in (not null). Fields are optional by default."),
    description: z.string().optional(),
    format: z.enum(["Long", "BigDecimal"]).optional().describe("For numbers that need exact precision"),
    pattern: z.string().optional().describe("Regular expression a string must match"),
    min_length: index.optional(),
    max_length: index.optional(),
    minimum: z.number().optional(),
    maximum: z.number().optional(),
    enum: z.array(z.string()).optional().describe("Allowed values"),
    examples: z.array(z.string()).optional(),
  })
  type FieldInput = Partial<z.infer<typeof fieldShape>>
  const toField = (f: FieldInput, base?: FieldDef): FieldDef => {
    const out: FieldDef = { ...(base ?? { name: f.name ?? "", type: "string" }) }
    const set = <K extends keyof FieldDef>(key: K, v: FieldDef[K] | undefined | null) => {
      if (v === undefined) return
      if (v === null) delete out[key]
      else out[key] = v
    }
    set("name", f.name)
    set("type", f.type)
    if (f.required !== undefined) out.required = f.required || undefined
    set("description", f.description)
    set("format", f.format)
    set("pattern", f.pattern)
    set("minLength", f.min_length)
    set("maxLength", f.max_length)
    set("minimum", f.minimum)
    set("maximum", f.maximum)
    set("enum", f.enum)
    set("examples", f.examples)
    if (out.pattern) {
      try {
        new RegExp(out.pattern)
      } catch (e) {
        throw new ToolError(`Invalid pattern for "${out.name}": ${(e as Error).message}`)
      }
    }
    if (out.minimum !== undefined && out.maximum !== undefined && out.minimum > out.maximum) throw new ToolError(`"${out.name}": minimum is greater than maximum.`)
    if (out.required === undefined) delete out.required
    return out
  }
  const schemaFileArg = z.string().describe("Schema file in the workspace, e.g. report.schema.json")
  const loadDefChecked = (file: string) => (requireSchemaName(file), loadSchemaFile(file))
  const dupField = (fields: { name: string }[]) => {
    const d = fields.find((f, i) => fields.findIndex((g) => g.name === f.name) !== i)
    if (d) throw new ToolError(`Field "${d.name}" is given twice.`)
  }

  tool(
    "schema_get",
    {
      title: "Get schema",
      description: "Read a schema. format outline (default) lists sheets, blocks and each block's fields with their rules. json_schema returns the draft-07 JSON Schema text.",
      inputSchema: { file: schemaFileArg, format: z.enum(["outline", "json_schema"]).default("outline") },
    },
    async ({ file, format }) => {
      const def = await loadDefChecked(file)
      return { summary: file, result: format === "json_schema" ? workbookToJsonSchemaText(def) : schemaOutline(def) }
    },
  )

  tool(
    "schema_create",
    {
      title: "Create schema",
      description: "Create a schema file: inferred from a data file (column types and nullability), or an empty one with the sheets you name. Asks for confirmation before overwriting.",
      inputSchema: {
        file: schemaFileArg.optional().describe("Defaults to the data file's name prefix when from_data_file is given (march.data.json → march.schema.json), otherwise <workbook>.schema.json"),
        from_data_file: z.string().optional().describe("Infer the schema from this data file"),
        name: strictName.optional().describe("Workbook name when starting empty. Defaults to the file name."),
        sheets: z.array(strictName).optional().describe("Empty sheets when starting empty"),
      },
      write: true,
    },
    async ({ file, from_data_file, name, sheets }) => {
      const def: WorkbookDef = from_data_file
        ? inferWorkbookDef(await loadData(from_data_file))
        : { name: name ?? (file ?? "new_workbook.schema.json").replace(/\.schema\.json$/, ""), sheets: (sheets ?? []).map((n) => ({ name: n, blocks: [] })) }
      const target = file ?? (from_data_file ? `${stripExt(from_data_file)}.schema.json` : `${def.name}.schema.json`)
      requireSchemaName(target)
      await writeFile(target, workbookToJsonSchemaText(def) + "\n")
      return { summary: `wrote ${target}`, result: { file: target, ...schemaOutline(def) } }
    },
  )

  tool(
    "schema_update_workbook",
    {
      title: "Update workbook",
      description: "Rename the schema's workbook or change its description. Data files are linked to a schema by workbook name, so rename the data's workbook too (data_update_workbook).",
      inputSchema: { file: schemaFileArg, new_name: strictName.optional(), description: z.string().optional() },
      write: true,
    },
    async ({ file, new_name, description }) => {
      const def = await loadDefChecked(file)
      if (new_name) def.name = new_name
      if (description !== undefined) def.description = description || undefined
      await saveDef(file, def)
      return { summary: `${file}: workbook ${def.name}`, result: schemaOutline(def) }
    },
  )

  tool(
    "schema_add_sheet",
    { title: "Add sheet", description: "Add an empty sheet to a schema.", inputSchema: { file: schemaFileArg, name: strictName, description: z.string().optional(), at: index.optional() }, write: true },
    async ({ file, name, description, at }) => {
      const def = await loadDefChecked(file)
      unique(def.sheets.map((s) => s.name), name, "sheet")
      def.sheets.splice(at ?? def.sheets.length, 0, { name, ...(description ? { description } : {}), blocks: [] })
      await saveDef(file, def)
      return { summary: `${file}: +sheet ${name}`, result: schemaOutline(def) }
    },
  )

  tool(
    "schema_update_sheet",
    { title: "Update sheet", description: "Rename a sheet in the schema or change its description.", inputSchema: { file: schemaFileArg, sheet: sheetArg, new_name: strictName.optional(), description: z.string().optional() }, write: true },
    async ({ file, sheet, new_name, description }) => {
      const def = await loadDefChecked(file)
      const s = getSDef(def, sheet)
      if (new_name && new_name !== sheet) {
        unique(def.sheets.map((x) => x.name), new_name, "sheet")
        s.name = new_name
      }
      if (description !== undefined) s.description = description || undefined
      await saveDef(file, def)
      return { summary: `${file}: sheet ${s.name}`, result: schemaOutline(def) }
    },
  )

  tool(
    "schema_remove_sheet",
    { title: "Remove sheet", description: "Remove a sheet and its blocks from a schema. Asks for confirmation in the app.", inputSchema: { file: schemaFileArg, sheet: sheetArg }, write: true, destructive: true },
    async ({ file, sheet }) => {
      const def = await loadDefChecked(file)
      const s = getSDef(def, sheet)
      await ask(`An MCP client wants to remove sheet "${sheet}" (${s.blocks.length} blocks) from ${file}`)
      def.sheets.splice(def.sheets.indexOf(s), 1)
      await saveDef(file, def)
      return { summary: `${file}: -sheet ${sheet}`, result: schemaOutline(def) }
    },
  )

  for (const kind of ["table", "list"] as const) {
    const fieldWord = kind === "table" ? "columns" : "item keys"
    tool(
      `schema_add_${kind}`,
      {
        title: `Add ${kind}`,
        description: `Add a ${kind} block to a schema sheet with its ${fieldWord} (name, type and rules).`,
        inputSchema: { file: schemaFileArg, sheet: sheetArg, name: strictName, description: z.string().optional(), fields: z.array(fieldShape).min(1).describe(`The ${fieldWord}, in order`) },
        write: true,
      },
      async ({ file, sheet, name, description, fields }) => {
        const def = await loadDefChecked(file)
        const s = getSDef(def, sheet)
        unique(s.blocks.map((b) => b.name), name, "block")
        dupField(fields)
        const defs = fields.map((f) => toField(f))
        s.blocks.push(kind === "table" ? { kind, name, ...(description ? { description } : {}), columns: defs } : { kind, name, ...(description ? { description } : {}), items: defs })
        await saveDef(file, def)
        return { summary: `${file}: +${kind} ${name}`, result: schemaOutline(def) }
      },
    )
    tool(
      `schema_update_${kind}`,
      {
        title: `Update ${kind}`,
        description: `Rename a ${kind} in the schema or change its description. Use the schema field tools for ${fieldWord}.`,
        inputSchema: { file: schemaFileArg, sheet: sheetArg, [kind]: z.string(), new_name: strictName.optional(), description: z.string().optional() },
        write: true,
      },
      async (args) => {
        const { file, sheet, new_name, description } = args as { file: string; sheet: string; new_name?: string; description?: string }
        const name = (args as Record<string, string>)[kind]!
        const def = await loadDefChecked(file)
        const b = getSBlock(def, sheet, name, kind)
        if (new_name && new_name !== name) {
          unique(getSDef(def, sheet).blocks.map((x) => x.name), new_name, "block")
          b.name = new_name
        }
        if (description !== undefined) b.description = description || undefined
        await saveDef(file, def)
        return { summary: `${file}: ${kind} ${b.name}`, result: schemaOutline(def) }
      },
    )
    tool(
      `schema_remove_${kind}`,
      {
        title: `Remove ${kind}`,
        description: `Remove a ${kind} block from a schema. Asks for confirmation in the app.`,
        inputSchema: { file: schemaFileArg, sheet: sheetArg, [kind]: z.string() },
        write: true,
        destructive: true,
      },
      async (args) => {
        const { file, sheet } = args as { file: string; sheet: string }
        const name = (args as Record<string, string>)[kind]!
        const def = await loadDefChecked(file)
        const b = getSBlock(def, sheet, name, kind)
        await ask(`An MCP client wants to remove ${kind} "${name}" from ${file}`)
        const s = getSDef(def, sheet)
        s.blocks.splice(s.blocks.indexOf(b), 1)
        await saveDef(file, def)
        return { summary: `${file}: -${kind} ${name}`, result: schemaOutline(def) }
      },
    )
  }

  const blockArgs = { file: schemaFileArg, sheet: sheetArg, block: z.string().describe("Table or list name") }

  tool(
    "schema_add_fields",
    {
      title: "Add fields",
      description: "Add fields to a table (columns) or list (item keys) in a schema. Data files are not changed.",
      inputSchema: { ...blockArgs, fields: z.array(fieldShape).min(1), at: index.optional().describe("Zero-based position. Defaults to the end.") },
      write: true,
    },
    async ({ file, sheet, block, fields, at }) => {
      const def = await loadDefChecked(file)
      const b = getSDef(def, sheet).blocks.find((x) => x.name === block)
      if (!b) throw new ToolError(`No block "${block}" in sheet "${sheet}" of the schema.`)
      const list = fieldsOf(b)
      dupField(fields)
      for (const f of fields) unique(list.map((x) => x.name), f.name, "field")
      list.splice(Math.min(at ?? list.length, list.length), 0, ...fields.map((f) => toField(f)))
      await saveDef(file, def)
      return { summary: `${file}: +${fields.length} fields in ${block}`, result: schemaOutline(def) }
    },
  )

  tool(
    "schema_update_field",
    {
      title: "Update field",
      description: "Change one field of a table or list in a schema: rename it, change its type or any rule. Only the properties you pass change. To clear a rule, pass an empty string for text rules or an empty array for enum and examples. Data files are not changed.",
      inputSchema: { ...blockArgs, field: z.string().describe("Current field name"), changes: fieldShape.partial() },
      write: true,
    },
    async ({ file, sheet, block, field, changes }) => {
      const def = await loadDefChecked(file)
      const b = getSDef(def, sheet).blocks.find((x) => x.name === block)
      if (!b) throw new ToolError(`No block "${block}" in sheet "${sheet}" of the schema.`)
      const list = fieldsOf(b)
      const i = list.findIndex((f) => f.name === field)
      if (i < 0) throw new ToolError(`No field "${field}" in ${block}. Fields: ${list.map((f) => f.name).join(", ")}.`)
      if (changes.name && changes.name !== field) unique(list.map((f) => f.name), changes.name, "field")
      const c = { ...changes }
      for (const k of ["description", "pattern"] as const) if (c[k] === "") (c as Record<string, unknown>)[k] = null
      for (const k of ["enum", "examples"] as const) if (Array.isArray(c[k]) && c[k]!.length === 0) (c as Record<string, unknown>)[k] = null
      list[i] = toField(c as FieldInput, list[i]!)
      await saveDef(file, def)
      return { summary: `${file}: ${block}.${field}`, result: { field: fieldOut(list[i]!) } }
    },
  )

  tool(
    "schema_remove_fields",
    {
      title: "Remove fields",
      description: "Remove fields from a table or list in a schema. Asks for confirmation in the app. Data files are not changed, so existing data may then fail validation.",
      inputSchema: { ...blockArgs, fields: z.array(z.string()).min(1) },
      write: true,
      destructive: true,
    },
    async ({ file, sheet, block, fields }) => {
      const def = await loadDefChecked(file)
      const b = getSDef(def, sheet).blocks.find((x) => x.name === block)
      if (!b) throw new ToolError(`No block "${block}" in sheet "${sheet}" of the schema.`)
      const list = fieldsOf(b)
      for (const f of fields) if (!list.some((x) => x.name === f)) throw new ToolError(`No field "${f}" in ${block}. Fields: ${list.map((x) => x.name).join(", ")}.`)
      if (fields.length >= list.length && b.kind === "table") throw new ToolError("A table needs at least one column.")
      await ask(`An MCP client wants to remove field(s) ${fields.join(", ")} from ${block} in ${file}`)
      const keep = list.filter((x) => !fields.includes(x.name))
      list.splice(0, list.length, ...keep)
      await saveDef(file, def)
      return { summary: `${file}: -${fields.length} fields from ${block}`, result: schemaOutline(def) }
    },
  )

  // ---------- import and export (file system) ----------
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

  return server
}
