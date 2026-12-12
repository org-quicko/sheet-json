import { z } from "zod"
import {
  validateWorkbook,
  type WorkbookData,
} from "@sheet-tools/core"
import { isSchemaFile, ToolError, cellText, fileArg, sheetArg, index } from "./context.ts"
import type { ToolContext } from "./context.ts"

/** Read, find and validate tools. */
export function registerQueryTools({ host, loadData, findSchemaFor, getBlock, issuesOut, tool }: ToolContext) {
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
}
