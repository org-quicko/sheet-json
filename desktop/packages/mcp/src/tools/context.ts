import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { isAbsolute } from "node:path"
import {
  isWorkbookSchema,
  jsonSchemaToWorkbook,
  parseWorkbookDataText,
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
  /** The workspace files (a folder for stdio, IndexedDB in the desktop app): bare file names only. A schema and a workbook are told apart by their content, not their name. */
  files: { list(): Promise<string[]>; read(name: string): Promise<string>; write(name: string, text: string): Promise<void>; remove(name: string): Promise<void> }
  /** Files elsewhere on disk, by absolute path. Only used after `confirm` approves the exact path. */
  external: { read(path: string): Promise<string>; write(path: string, text: string): Promise<void> }
  /**
   * Paths outside the workspace that the person approved. Give the same set to every server of a session (the HTTP transport
   * makes a new server for each request), so an approval lasts until the app restarts. Defaults to a set for this server only.
   */
  approved?: Set<string>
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

/** Tools come in three groups, shown in their prefix: file_* (files), schema_* (schema definitions) and workbook_* (workbook data). */
export const GROUPS: Record<string, string> = { file: "Files: ", schema: "Schema: ", workbook: "Workbook: " }

export const isPath = (file: string) => isAbsolute(file)

/** Where a tool finds a file: a bare name in the workspace, or the absolute path of a file opened from anywhere on disk. */
export const fileArg = z.string().describe("Workbook file: a name in the workspace (report.data.json) or an absolute path to a file opened from disk. Edits are saved in place.")
export const schemaOpt = z.string().optional().describe("Optional schema file (workspace name or absolute path). Workbooks are not linked to a schema: give one to convert values to its column types and to check the rows you touch.")
export const sheetArg = z.string().describe("Sheet name")
export const strictName = z.string().trim().min(1).max(200)
export const index = z.number().int().min(0)
export const cellValue = z.unknown().describe("A string, number, boolean, null, object or array")

/** The helpers every tool group shares: loading and saving files, finding sheets and blocks, confirmations, and the `tool` registrar. */
export function createToolContext(server: McpServer, host: McpHost) {
  // ---------- helpers ----------
  const approved = host.approved ?? new Set<string>()
  const approve = async (path: string) => {
    if (approved.has(path)) return
    await ask(`An MCP client wants to read and change ${path}`, "The file is edited in place and stays where it is. Approved until Sheet Tools restarts.")
    approved.add(path)
  }
  const readText = async (file: string) => {
    if (!isPath(file)) return host.files.read(file)
    await approve(file)
    return host.external.read(file)
  }
  const writeText = async (file: string, text: string) => {
    if (!isPath(file)) return host.files.write(file, text)
    await approve(file)
    return host.external.write(file, text)
  }
  const parseJson = (file: string, raw: string): unknown => {
    try {
      return JSON.parse(raw)
    } catch (e) {
      throw new ToolError(`${file} is not valid JSON: ${(e as Error).message}`)
    }
  }
  const loadData = async (file: string): Promise<WorkbookData> => {
    const raw = await readText(file)
    if (isWorkbookSchema(parseJson(file, raw))) throw new ToolError(`${file} is a schema, not a workbook. Use schema_get.`)
    return parseWorkbookDataText(raw)
  }
  const loadSchemaFile = async (file: string): Promise<WorkbookDef> => {
    const json = parseJson(file, await readText(file))
    if (!isWorkbookSchema(json)) throw new ToolError(`${file} is not a sheet-json schema.`)
    return jsonSchemaToWorkbook(json)
  }
  /** Workbooks and schemas are unlinked: a schema is only used when the caller names it. */
  const schemaFor = async (schemaFile?: string): Promise<{ file: string; def: WorkbookDef } | undefined> => (schemaFile ? { file: schemaFile, def: await loadSchemaFile(schemaFile) } : undefined)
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
  const ask = async (message: string, detail?: string) => {
    if (!(await host.confirm(message, detail))) throw new ToolError(`Declined: ${message}`)
  }
  const exists = async (file: string) => (isPath(file) ? readText(file).then(() => true, () => false) : (await host.files.list()).includes(file))
  const writeFile = async (file: string, content: string, overwrite = false) => {
    if (!overwrite && (await exists(file))) await ask(`An MCP client wants to overwrite ${file}`, "The existing file will be replaced.")
    await writeText(file, content)
  }
  /** Saves a workbook in place. Its structure is never touched by the data tools, so nothing else is written. */
  const save = (file: string, data: WorkbookData) => writeText(file, JSON.stringify(data, null, 2) + "\n")
  const issuesOut = (issues: CellIssue[], limit = 100) => ({
    problemCount: issues.length,
    problems: issues.slice(0, limit).map((i) => ({ sheet: i.sheet, block: i.block, row: i.row, column: i.field ?? i.col, message: i.message })),
    truncated: issues.length > limit,
  })
  /** Problems in one block (optionally from a row on), checked against the schema file the caller names, if any. */
  const check = async (data: WorkbookData, sheet: string, block: string, fromRow = 0, schemaFile?: string) => {
    const found = await schemaFor(schemaFile)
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

  /** Registers a tool: logs activity and turns thrown errors into MCP tool errors. */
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

  return { server, host, loadData, loadSchemaFile, schemaFor, readText, writeText, getSheet, getBlock, getTable, getList, blockDefOf, columnRules, itemRule, unique, ask, exists, writeFile, save, issuesOut, check, outline, tool }
}

export type ToolContext = ReturnType<typeof createToolContext>
