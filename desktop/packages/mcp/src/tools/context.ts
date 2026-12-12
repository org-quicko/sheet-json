import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import {
  jsonSchemaToWorkbook,
  parseWorkbookDataText,
  reconcileDef,
  toSchemaFileName,
  workbookToJsonSchemaText,
  validateWorkbook,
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

export const isSchemaFile = (f: string) => f.endsWith(".schema.json")

export class ToolError extends Error {}

export function text(value: unknown) {
  return { content: [{ type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }] }
}

/** Turns text into the value a column or item expects. Without a rule it infers numbers, booleans and null. */
export function coerce(value: unknown, rule?: FieldDef): CellValue {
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

export const cellText = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v))
export const portable = (n: string) => n.replace(/[^A-Za-z0-9._-]+/g, "_")

/** Tools come in three groups, shown in their prefix: file_* (workspace files), schema_* (schema definitions) and data_* (data documents). */
export const GROUPS: Record<string, string> = { file: "Files: ", schema: "Schema: ", data: "Data: " }

export const fileArg = z.string().describe("Data file in the workspace, e.g. report.data.json")
export const sheetArg = z.string().describe("Sheet name")
export const strictName = z.string().trim().min(1).max(200)
export const index = z.number().int().min(0)
export const cellValue = z.unknown().describe("A string, number, boolean, null, object or array")

/** The helpers every tool group shares: loading and saving files, finding sheets and blocks, confirmations, and the `tool` registrar. */
export function createToolContext(server: McpServer, host: McpHost) {
  // ---------- helpers ----------
  const loadData = async (file: string): Promise<WorkbookData> => {
    if (isSchemaFile(file)) throw new ToolError(`${file} is a schema, not a data file. Use schema_get.`)
    const data = parseWorkbookDataText(await host.files.read(file))
    sourceOf.set(data, file)
    return data
  }
  /** Which file a loaded workbook came from, so its own schema (the one saved next to it) can be found. */
  const sourceOf = new WeakMap<WorkbookData, string>()
  const loadSchemaFile = async (file: string): Promise<WorkbookDef> => jsonSchemaToWorkbook(JSON.parse(await host.files.read(file)))
  const findSchemaFor = async (data: WorkbookData, schemaFile?: string): Promise<{ file: string; def: WorkbookDef } | undefined> => {
    const files = await host.files.list()
    // A data file owns the schema saved next to it (report.data.json and report.schema.json); other schemas are matched by workbook name.
    const own = sourceOf.has(data) ? toSchemaFileName(sourceOf.get(data)!) : undefined
    if (!schemaFile && own && files.includes(own)) {
      try {
        return { file: own, def: await loadSchemaFile(own) }
      } catch {
        /* unreadable: fall back to matching by name */
      }
    }
    const candidates = schemaFile ? [schemaFile] : files.filter(isSchemaFile)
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
  /** Saves a data file. Its own schema, when it has one, follows the data: new sheets, blocks and columns are added, removed ones dropped. */
  const save = async (file: string, data: WorkbookData) => {
    await host.files.write(file, JSON.stringify(data, null, 2) + "\n")
    const own = toSchemaFileName(file)
    if (!(await exists(own))) return
    try {
      const def = await loadSchemaFile(own)
      const next = reconcileDef(def, data)
      if (next !== def) await host.files.write(own, workbookToJsonSchemaText(next) + "\n")
    } catch {
      /* an unreadable schema is left alone */
    }
  }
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

  return { server, host, loadData, loadSchemaFile, findSchemaFor, getSheet, getBlock, getTable, getList, blockDefOf, columnRules, itemRule, unique, requireWrites, ask, exists, writeFile, save, issuesOut, check, outline, tool }
}

export type ToolContext = ReturnType<typeof createToolContext>
