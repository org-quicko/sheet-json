import { z } from "zod"
import {
  type BlockDef,
  type CellValue,
  type ListData,
} from "@sheet-tools/core"
import { ToolError, coerce, fileArg, sheetArg, strictName, index, cellValue } from "./context.ts"
import type { ToolContext } from "./context.ts"

/** List block tools: add, change and remove lists and their items. */
export function registerListTools({ loadData, findSchemaFor, getSheet, getList, blockDefOf, itemRule, unique, ask, save, check, outline, tool }: ToolContext) {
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
}
