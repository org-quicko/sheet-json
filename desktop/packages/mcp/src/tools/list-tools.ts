import { z } from "zod"
import {
  type BlockDef,
  type CellValue,
} from "@sheet-tools/core"
import { ToolError, coerce, fileArg, schemaOpt, sheetArg, index, cellValue } from "./context.ts"
import type { ToolContext } from "./context.ts"

/** List item tools. A workbook's structure is fixed, so these only add, change, remove and reorder items. */
export function registerListTools({ loadData, schemaFor, getList, blockDefOf, itemRule, ask, save, check, tool }: ToolContext) {
  const toItem = (r: unknown, def?: BlockDef): Record<string, CellValue> => {
    if (typeof r !== "object" || r === null || Array.isArray(r)) throw new ToolError('List items must be objects like {"currency": "INR"}.')
    return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, coerce(v, itemRule(k, def))]))
  }

  tool(
    "workbook_add_items",
    {
      title: "Add items",
      description: 'Add items to a list block. Each item is an object like {"currency": "INR"}.',
      inputSchema: { file: fileArg, sheet: sheetArg, list: z.string(), schema_file: schemaOpt, items: z.array(z.record(cellValue)).min(1).max(5000), at: index.optional().describe("Zero-based position. Defaults to the end.") },
      write: true,
    },
    async ({ file, sheet, list, schema_file, items, at }) => {
      const data = await loadData(file)
      const l = getList(data, sheet, list)
      const found = await schemaFor(schema_file)
      const def = blockDefOf(found?.def, sheet, list)
      const start = Math.min(at ?? l.items.length, l.items.length)
      l.items.splice(start, 0, ...items.map((i) => toItem(i, def)))
      await save(file, data)
      return { summary: `${file}: +${items.length} items`, result: { added: items.length, firstNewItem: start, ...(await check(data, sheet, list, start, schema_file)) } }
    },
  )

  tool(
    "workbook_update_items",
    {
      title: "Update items",
      description: "Change the value of existing list items by zero-based index. Keys are fixed by the schema the workbook was made from and cannot be renamed.",
      inputSchema: { file: fileArg, sheet: sheetArg, list: z.string(), schema_file: schemaOpt, updates: z.array(z.object({ index, value: cellValue })).min(1).max(1000) },
      write: true,
    },
    async ({ file, sheet, list, schema_file, updates }) => {
      const data = await loadData(file)
      const l = getList(data, sheet, list)
      const found = await schemaFor(schema_file)
      const def = blockDefOf(found?.def, sheet, list)
      for (const u of updates) {
        const item = l.items[u.index]
        if (!item) throw new ToolError(`Item ${u.index} does not exist (list has ${l.items.length} items).`)
        const key = Object.keys(item)[0]
        if (key === undefined) throw new ToolError(`Item ${u.index} has no key.`)
        l.items[u.index] = { [key]: coerce(u.value, itemRule(key, def)) }
      }
      await save(file, data)
      return { summary: `${file}: ${updates.length} items updated`, result: { updated: updates.length, ...(await check(data, sheet, list, 0, schema_file)) } }
    },
  )

  tool(
    "workbook_remove_items",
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

  tool(
    "workbook_move_items",
    {
      title: "Move items",
      description: "Reorder a list: move `count` items starting at zero-based item `from` so the first of them ends up at zero-based item `to`.",
      inputSchema: { file: fileArg, sheet: sheetArg, list: z.string(), from: index, to: index, count: z.number().int().min(1).max(5000).default(1) },
      write: true,
    },
    async ({ file, sheet, list, from, to, count }) => {
      const data = await loadData(file)
      const l = getList(data, sheet, list)
      if (from + count > l.items.length) throw new ToolError(`Items ${from}-${from + count - 1} do not all exist (list has ${l.items.length} items).`)
      const moved = l.items.splice(from, count)
      if (to > l.items.length) throw new ToolError(`Item ${to} is out of range (after the move the list has ${l.items.length + count} items).`)
      l.items.splice(to, 0, ...moved)
      await save(file, data)
      return { summary: `${file}: moved ${count} items`, result: { moved: count, from, to } }
    },
  )
}
