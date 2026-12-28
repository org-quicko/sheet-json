import { z } from "zod"
import {
  arrayItems,
  FIELD_TYPES,
  workbookToJsonSchemaText,
  type BlockDef,
  type FieldDef,
  type WorkbookDef,
} from "@sheet-tools/core"
import { isSchemaFile, ToolError, sheetArg, strictName, index } from "./context.ts"
import type { ToolContext } from "./context.ts"

/** Schema tools: create and edit schema definitions. */
export function registerSchemaTools({ loadSchemaFile, writeText, unique, ask, writeFile, tool }: ToolContext) {
  const requireSchemaName = (file: string) => {
    if (!isSchemaFile(file)) throw new ToolError("Use a schema file name ending in .schema.json.")
  }
  const saveDef = (file: string, def: WorkbookDef) => writeText(file, workbookToJsonSchemaText(def) + "\n")
  const schemaOutline = (def: WorkbookDef) => ({
    workbook: def.name,
    description: def.description,
    sheets: def.sheets.map((s) => ({
      name: s.name,
      blocks: s.blocks.map((b) => ({ name: b.name, kind: b.kind, fields: (b.kind === "table" ? b.columns : b.items).map(fieldOut) })),
    })),
  })
  const fieldOut = (f: FieldDef): Record<string, unknown> => ({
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
    ...(f.nullable !== undefined ? { nullable: f.nullable } : {}),
    ...(f.properties ? { keys: f.properties.map(fieldOut) } : {}),
    ...(f.additionalProperties ? { other_keys: true } : {}),
    ...(f.items ? { item_type: f.items.type } : {}),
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

  const fieldRules = {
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
  }
  // A key can have keys of its own. TypeScript cannot infer a recursive type, so it is written out here.
  const flatField = z.object({
    ...fieldRules,
    nullable: z.boolean().optional().describe("Only for a key of an object: whether its value may be null. By default a required key may not be null and any other key may."),
    other_keys: z.boolean().optional().describe('Only for type "object" with keys: keys that are not listed are allowed too. Default false.'),
    item_type: z.enum(["any", ...FIELD_TYPES] as ["any", ...FieldDef["type"][]]).optional().describe('Only for type "array": the type of every item. Leave out, or pass "any", to allow items of any type.'),
  })
  type KeyOutput = z.output<typeof flatField> & { keys?: KeyOutput[] }
  type KeyInput = z.input<typeof flatField> & { keys?: KeyInput[] }
  const keyShape: z.ZodType<KeyOutput, z.ZodTypeDef, KeyInput> = z.lazy(() => fieldShape)
  const fieldShape = flatField.extend({
    keys: z
      .array(keyShape)
      .optional()
      .describe('Only for type "object": the keys of the object, each with the same rules as a field. Leave out to allow any object. In schema_update_field, an empty array removes the keys.'),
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
    set("nullable", f.nullable)
    if (f.other_keys !== undefined) set("additionalProperties", f.other_keys || null)
    set("description", f.description)
    set("format", f.format)
    set("pattern", f.pattern)
    set("minLength", f.min_length)
    set("maxLength", f.max_length)
    set("minimum", f.minimum)
    set("maximum", f.maximum)
    set("enum", f.enum)
    set("examples", f.examples)
    if (f.item_type !== undefined && f.item_type !== out.items?.type) {
      if (f.item_type !== "any" && out.type !== "array") throw new ToolError(`"${out.name}" has an item_type, so its type must be array.`)
      set("items", f.item_type === "any" ? null : arrayItems(f.item_type))
    }
    if (out.type !== "array") delete out.items
    if (f.keys !== undefined) {
      if (!f.keys.length) delete out.properties
      else {
        if (out.type !== "object") throw new ToolError(`"${out.name}" has keys, so its type must be object.`)
        dupKey(out.name, f.keys)
        out.properties = f.keys.map((k) => toField(k))
      }
    }
    // Only an object has keys.
    if (out.type !== "object") delete out.properties
    if (!out.properties) delete out.additionalProperties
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
  const schemaFileArg = z.string().describe("Schema file: a name in the workspace (report.schema.json) or an absolute path to a file opened from disk. Edits are saved in place.")
  const loadDefChecked = (file: string) => loadSchemaFile(file)
  const dupKey = (object: string, keys: { name?: string }[]) => {
    const d = keys.find((k, i) => keys.findIndex((x) => x.name === k.name) !== i)
    if (d) throw new ToolError(`Key "${d.name}" is given twice in "${object}".`)
  }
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
      description: "Create an empty schema file with the sheets you name (add tables and lists with schema_add_table and schema_add_list). Asks for confirmation before overwriting.",
      inputSchema: {
        file: schemaFileArg.optional().describe("Defaults to <workbook>.schema.json in the workspace"),
        name: strictName.optional().describe("Workbook name. Defaults to the file name."),
        sheets: z.array(strictName).optional().describe("Empty sheets to start with"),
      },
      write: true,
    },
    async ({ file, name, sheets }) => {
      const def: WorkbookDef = { name: name ?? (file ?? "new_workbook.schema.json").replace(/^.*[\\/]/, "").replace(/\.schema\.json$/, ""), sheets: (sheets ?? []).map((n) => ({ name: n, blocks: [] })) }
      const target = file ?? `${def.name}.schema.json`
      requireSchemaName(target)
      await writeFile(target, workbookToJsonSchemaText(def) + "\n")
      return { summary: `wrote ${target}`, result: { file: target, ...schemaOutline(def) } }
    },
  )

  tool(
    "schema_update_workbook",
    {
      title: "Update workbook",
      description: "Rename the schema's workbook or change its description. Workbooks already made from this schema are separate files and are not changed.",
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
      description: "Add fields to a table (columns) or list (item keys) in a schema. Workbooks made from this schema are not changed.",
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
      description: "Change one field of a table or list in a schema: rename it, change its type or any rule. Only the properties you pass change. To clear a rule, pass an empty string for text rules or an empty array for enum and examples. Workbooks made from this schema are not changed.",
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
      description: "Remove fields from a table or list in a schema. Asks for confirmation in the app. Workbooks made from this schema are not changed, so they may no longer fit it (check with workbook_validate).",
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
}
