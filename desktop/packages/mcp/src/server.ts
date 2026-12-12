import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import {
  createEmptyData,
  inferWorkbookDef,
  jsonSchemaToWorkbook,
  parseWorkbookDataText,
  validateWorkbook,
  workbookToJsonSchemaText,
  type BlockData,
  type BlockDef,
  type CellIssue,
  type FieldDef,
  type WorkbookData,
  type WorkbookDef,
} from "@sheet-tools/core"

/** What the MCP server needs from whoever hosts it (the desktop app, or the stdio CLI). */
export interface McpHost {
  files: { list(): Promise<string[]>; read(name: string): Promise<string>; write(name: string, text: string): Promise<void> }
  /** Whether tools that change files may run. */
  writesAllowed(): boolean
  /** Ask a human before overwriting an existing file. */
  confirmOverwrite(file: string): Promise<boolean>
  /** Called after every tool call, for the activity log. */
  onActivity?(entry: { tool: string; ok: boolean; summary: string }): void
}

const isSchemaFile = (f: string) => f.endsWith(".schema.json")

export class ToolError extends Error {}

function text(value: unknown) {
  return { content: [{ type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }] }
}

function coerce(value: unknown, rule?: FieldDef): unknown {
  if (typeof value !== "string" || !rule) return value
  const t = value.trim()
  if (t === "") return rule.nullAllowed ? null : value
  if ((rule.type === "number" || rule.type === "integer") && Number.isFinite(Number(t))) return Number(t)
  if (rule.type === "boolean" && (t === "true" || t === "false")) return t === "true"
  return value
}

function columnRules(block: BlockData, def?: BlockDef): (FieldDef | undefined)[] {
  if (block["@entity"] !== "table" || def?.kind !== "table") return []
  return block.header.map((h) => def.columns.find((c) => c.name === h))
}

export function createSheetToolsServer(host: McpHost): McpServer {
  const server = new McpServer({ name: "sheet-tools", version: "0.1.0" })

  const loadData = async (file: string): Promise<WorkbookData> => {
    if (isSchemaFile(file)) throw new ToolError(`${file} is a schema, not a data file. Use get_schema.`)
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
  const findBlock = (data: WorkbookData, sheet: string, block: string): BlockData => {
    const b = data.sheets.find((s) => s.name === sheet)?.blocks.find((x) => x.name === block)
    if (!b) throw new ToolError(`No block "${block}" in sheet "${sheet}".`)
    return b
  }
  const requireWrites = () => {
    if (!host.writesAllowed()) throw new ToolError("Writes are disabled. Turn on “Allow MCP writes” in Sheet Tools to let tools change files.")
  }
  const writeNew = async (file: string, content: string) => {
    if ((await host.files.list()).includes(file) && !(await host.confirmOverwrite(file))) throw new ToolError(`Not written: ${file} already exists and overwriting was declined.`)
    await host.files.write(file, content)
  }
  const issuesOut = (issues: CellIssue[], limit = 100) => ({
    problemCount: issues.length,
    problems: issues.slice(0, limit).map((i) => ({ sheet: i.sheet, block: i.block, row: i.row, column: i.field ?? i.col, message: i.message })),
    truncated: issues.length > limit,
  })

  /** Wraps a handler: logs activity and converts errors into MCP tool errors. */
  const tool = <S extends z.ZodRawShape>(
    name: string,
    config: { title: string; description: string; inputSchema: S; write?: boolean },
    handler: (args: z.objectOutputType<S, z.ZodTypeAny>) => Promise<{ summary: string; result: unknown }>,
  ) => {
    server.registerTool(
      name,
      {
        title: config.title,
        description: config.description,
        inputSchema: config.inputSchema,
        annotations: { readOnlyHint: !config.write, destructiveHint: false, openWorldHint: false },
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

  tool(
    "list_workbooks",
    { title: "List workbooks", description: "List the schema (*.schema.json) and data (*.json) files in the Sheet Tools workspace, with workbook names and block summaries.", inputSchema: {} },
    async () => {
      const files = await host.files.list()
      const out = []
      for (const file of files) {
        try {
          if (isSchemaFile(file)) {
            const def = await loadSchemaFile(file)
            out.push({ file, kind: "schema", workbook: def.name, sheets: def.sheets.map((s) => ({ name: s.name, blocks: s.blocks.map((b) => ({ name: b.name, kind: b.kind })) })) })
          } else {
            const data = await loadData(file)
            out.push({
              file,
              kind: "data",
              workbook: data.name,
              sheets: data.sheets.map((s) => ({ name: s.name, blocks: s.blocks.map((b) => ({ name: b.name, kind: b["@entity"], rows: b["@entity"] === "table" ? b.rows.length : b.items.length })) })),
            })
          }
        } catch (e) {
          out.push({ file, kind: "unreadable", error: (e as Error).message })
        }
      }
      return { summary: `${files.length} files`, result: out }
    },
  )

  tool(
    "get_schema",
    { title: "Get schema", description: "Return a workbook's JSON Schema (draft-07, sheet-json shape).", inputSchema: { file: z.string().describe("Schema file name, e.g. report_workbook.schema.json") } },
    async ({ file }) => {
      const def = await loadSchemaFile(file)
      return { summary: file, result: workbookToJsonSchemaText(def) }
    },
  )

  tool(
    "read_block",
    {
      title: "Read block",
      description: "Read rows of a table block (header and rows) or items of a list block from a data file, with paging.",
      inputSchema: {
        file: z.string(),
        sheet: z.string(),
        block: z.string(),
        offset: z.number().int().min(0).default(0),
        limit: z.number().int().min(1).max(500).default(50),
      },
    },
    async ({ file, sheet, block, offset, limit }) => {
      const b = findBlock(await loadData(file), sheet, block)
      const total = b["@entity"] === "table" ? b.rows.length : b.items.length
      const slice = b["@entity"] === "table" ? { header: b.header, rows: b.rows.slice(offset, offset + limit) } : { items: b.items.slice(offset, offset + limit) }
      return { summary: `${file} › ${sheet} › ${block}`, result: { kind: b["@entity"], total, offset, ...slice } }
    },
  )

  tool(
    "validate_data",
    {
      title: "Validate data",
      description: "Validate a data file against the schema whose workbook name matches (or an explicit schema file). Returns cell-level problems.",
      inputSchema: { file: z.string(), schema_file: z.string().optional() },
    },
    async ({ file, schema_file }) => {
      const data = await loadData(file)
      const found = await findSchemaFor(data, schema_file)
      if (!found) throw new ToolError(`No schema found for workbook "${data.name}". Create one with create_schema_from_data.`)
      const issues = validateWorkbook(data, found.def)
      return { summary: `${file}: ${issues.length} problems`, result: { schema: found.file, ...issuesOut(issues) } }
    },
  )

  tool(
    "create_schema_from_data",
    {
      title: "Create schema from data",
      description: "Infer a schema from a data file (column types and nullability) and save it as <workbook>.schema.json. Overwriting an existing schema asks for confirmation in the app.",
      inputSchema: { data_file: z.string(), schema_file: z.string().optional() },
      write: true,
    },
    async ({ data_file, schema_file }) => {
      const data = await loadData(data_file)
      const def = inferWorkbookDef(data)
      const file = schema_file ?? `${def.name}.schema.json`
      if (!isSchemaFile(file)) throw new ToolError("schema_file must end with .schema.json")
      await writeNew(file, workbookToJsonSchemaText(def) + "\n")
      return { summary: `wrote ${file}`, result: { file, workbook: def.name } }
    },
  )

  tool(
    "create_data_from_schema",
    {
      title: "Create empty data file from schema",
      description: "Create an empty data workbook (headers, no rows) from a schema file.",
      inputSchema: { schema_file: z.string(), file: z.string().optional() },
      write: true,
    },
    async ({ schema_file, file }) => {
      const def = await loadSchemaFile(schema_file)
      const target = file ?? `${def.name}.json`
      if (isSchemaFile(target)) throw new ToolError("file must be a data file (not *.schema.json)")
      await writeNew(target, JSON.stringify(createEmptyData(def), null, 2) + "\n")
      return { summary: `wrote ${target}`, result: { file: target } }
    },
  )

  tool(
    "update_cells",
    {
      title: "Update cells",
      description: "Set cell values in a table block. Columns can be given by name or zero-based index. Values are coerced to the column type when a schema exists. Returns problems for the touched rows.",
      inputSchema: {
        file: z.string(),
        sheet: z.string(),
        block: z.string(),
        updates: z.array(z.object({ row: z.number().int().min(0), column: z.union([z.string(), z.number().int().min(0)]), value: z.unknown() })).min(1).max(1000),
      },
      write: true,
    },
    async ({ file, sheet, block, updates }) => {
      const data = await loadData(file)
      const b = findBlock(data, sheet, block)
      if (b["@entity"] !== "table") throw new ToolError("update_cells works on table blocks.")
      const found = await findSchemaFor(data)
      const def = found?.def.sheets.find((s) => s.name === sheet)?.blocks.find((x) => x.name === block)
      const rules = columnRules(b, def)
      for (const u of updates) {
        const row = b.rows[u.row]
        if (!row) throw new ToolError(`Row ${u.row} does not exist (block has ${b.rows.length} rows).`)
        const col = typeof u.column === "number" ? u.column : b.header.indexOf(u.column)
        if (col < 0 || col >= b.header.length) throw new ToolError(`Unknown column ${JSON.stringify(u.column)}.`)
        row[col] = coerce(u.value, rules[col]) as never
      }
      await host.files.write(file, JSON.stringify(data, null, 2) + "\n")
      const touched = new Set(updates.map((u) => u.row))
      const issues = found ? validateWorkbook(data, found.def).filter((i) => i.sheet === sheet && i.block === block && touched.has(i.row)) : []
      return { summary: `${file}: ${updates.length} cells`, result: { updated: updates.length, schema: found?.file ?? null, ...issuesOut(issues) } }
    },
  )

  tool(
    "add_rows",
    {
      title: "Add rows",
      description: "Append rows to a table block, or key/value items to a list block ({\"key\": value} objects). Table rows are arrays in header order.",
      inputSchema: { file: z.string(), sheet: z.string(), block: z.string(), rows: z.array(z.unknown()).min(1).max(5000) },
      write: true,
    },
    async ({ file, sheet, block, rows }) => {
      const data = await loadData(file)
      const b = findBlock(data, sheet, block)
      const found = await findSchemaFor(data)
      const def = found?.def.sheets.find((s) => s.name === sheet)?.blocks.find((x) => x.name === block)
      const start = b["@entity"] === "table" ? b.rows.length : b.items.length
      if (b["@entity"] === "table") {
        const rules = columnRules(b, def)
        for (const r of rows) {
          if (!Array.isArray(r) || r.length !== b.header.length) throw new ToolError(`Each row must be an array of ${b.header.length} cells (${b.header.join(", ")}).`)
          b.rows.push(r.map((v, i) => coerce(v, rules[i])) as never)
        }
      } else {
        for (const r of rows) {
          if (typeof r !== "object" || r === null || Array.isArray(r)) throw new ToolError("List items must be objects like {\"key\": value}.")
          b.items.push(r as never)
        }
      }
      await host.files.write(file, JSON.stringify(data, null, 2) + "\n")
      const issues = found ? validateWorkbook(data, found.def).filter((i) => i.sheet === sheet && i.block === block && i.row >= start) : []
      return { summary: `${file}: +${rows.length} rows`, result: { added: rows.length, firstNewRow: start, schema: found?.file ?? null, ...issuesOut(issues) } }
    },
  )

  return server
}
