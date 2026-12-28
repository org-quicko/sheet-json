import type { BlockDef, FieldDef, FieldFormat, FieldType, ListDef, SheetDef, TableDef, WorkbookDef } from "./model"
import { FIELD_TYPES } from "./model"
import { SheetJsonError } from "./data"

/* ---------- WorkbookDef -> JSON Schema (draft-07, same shape as Sheet Tools web output) ---------- */

/** `nullable` is for list keys, whose values are always allowed to be null; table columns are nullable unless required. */
function fieldSchema(field: FieldDef, nullable = false): Record<string, unknown> {
  const s: Record<string, unknown> = {}
  // Optional is the default, written the way sheet-json does it: the type plus "null".
  s.type = nullable || (field.nullable ?? !field.required) ? [field.type, "null"] : field.type
  if (field.format) s.format = field.format.toLowerCase()
  if (field.description) s.description = field.description
  if (field.examples?.length) s.examples = field.examples
  if (field.enum?.length) s.enum = field.enum.map((v) => typedText(v, field.type))
  if (field.pattern) s.pattern = field.pattern
  if (field.minLength !== undefined) s.minLength = field.minLength
  if (field.maxLength !== undefined) s.maxLength = field.maxLength
  if (field.minimum !== undefined) s.minimum = field.minimum
  if (field.maximum !== undefined) s.maximum = field.maximum
  if (field.type === "object" && field.properties) {
    const named = field.properties.filter((p) => p.name)
    s.properties = Object.fromEntries(named.map((p) => [p.name, fieldSchema(p)]))
    const required = named.filter((p) => p.required).map((p) => p.name)
    if (required.length) s.required = required
    s.additionalProperties = !!field.additionalProperties
  }
  if (field.type === "array" && field.items) s.items = fieldSchema(field.items)
  return s
}

/** Allowed values are kept as text; in the JSON Schema they have the type of the field, or no value could match them. */
function typedText(text: string, type: FieldType): unknown {
  if ((type === "number" || type === "integer") && text.trim() && Number.isFinite(Number(text))) return Number(text)
  if (type === "boolean" && (text === "true" || text === "false")) return text === "true"
  return text
}

const nameProp = (name: string) => ({ type: "string", enum: [name] })
const entityProp = (entity: string) => ({ type: "string", enum: [entity] })

function blockSchema(block: BlockDef): Record<string, unknown> {
  const description = block.description ? { description: block.description } : {}
  if (block.kind === "list") {
    const properties: Record<string, unknown> = {}
    for (const item of block.items) if (item.name) properties[item.name] = fieldSchema(item, true)
    return {
      type: "object",
      ...description,
      properties: {
        name: nameProp(block.name),
        "@entity": entityProp("list"),
        items: { type: "array", items: { type: "object", properties, additionalProperties: false } },
      },
      required: ["name", "@entity", "items"],
    }
  }
  const n = block.columns.length
  return {
    type: "object",
    ...description,
    properties: {
      name: nameProp(block.name),
      "@entity": entityProp("table"),
      header: {
        type: "array",
        items: block.columns.map((c) => nameProp(c.name || "unnamed")),
        additionalItems: false,
        minItems: n,
        maxItems: n,
      },
      rows: {
        type: "array",
        items: { type: "array", items: block.columns.map((c) => fieldSchema(c)), additionalItems: false, minItems: n, maxItems: n },
      },
    },
    required: ["name", "@entity", "header", "rows"],
  }
}

export function workbookToJsonSchema(wb: WorkbookDef): Record<string, unknown> {
  return {
    $schema: "http://json-schema.org/draft-07/schema#",
    type: "object",
    ...(wb.description ? { description: wb.description } : {}),
    properties: {
      name: nameProp(wb.name),
      "@entity": entityProp("workbook"),
      sheets: {
        type: "array",
        items: {
          oneOf: wb.sheets.map((sheet) => ({
            type: "object",
            ...(sheet.description ? { description: sheet.description } : {}),
            properties: {
              name: nameProp(sheet.name),
              "@entity": entityProp("sheet"),
              blocks: { type: "array", items: { oneOf: sheet.blocks.map(blockSchema) } },
            },
            required: ["name", "@entity", "blocks"],
          })),
        },
      },
    },
    required: ["name", "@entity", "sheets"],
  }
}

export function workbookToJsonSchemaText(wb: WorkbookDef): string {
  return JSON.stringify(workbookToJsonSchema(wb), null, 2)
}

/* ---------- JSON Schema -> WorkbookDef ---------- */

function enumName(node: any, what: string): string {
  const v = node?.properties?.name?.enum?.[0]
  if (typeof v !== "string") throw new SheetJsonError(`${what} is missing properties.name.enum[0].`)
  return v
}

function fieldFromSchema(name: string, s: any, nullable = false): FieldDef {
  const rawType = s?.type
  const types: string[] = Array.isArray(rawType) ? rawType : [rawType ?? "string"]
  const required = !nullable && !types.includes("null")
  const base = (types.find((t) => t !== "null") ?? "string") as string
  const type: FieldType = (FIELD_TYPES as string[]).includes(base) ? (base as FieldType) : "string"
  const field: FieldDef = { name, type }
  if (required) field.required = true
  if (typeof s?.format === "string") {
    const f = s.format.toLowerCase()
    if (f === "long") field.format = "Long"
    else if (f === "bigdecimal") field.format = "BigDecimal" as FieldFormat
  }
  if (typeof s?.description === "string") field.description = s.description
  if (Array.isArray(s?.examples)) field.examples = s.examples.map(String)
  if (Array.isArray(s?.enum)) field.enum = s.enum.map(String)
  if (typeof s?.pattern === "string") field.pattern = s.pattern
  for (const k of ["minLength", "maxLength", "minimum", "maximum"] as const) {
    if (typeof s?.[k] === "number") field[k] = s[k]
  }
  if (type === "object" && s?.properties && typeof s.properties === "object") {
    field.properties = Object.entries(s.properties as Record<string, unknown>).map(([k, v]) => {
      const key = fieldFromSchema(k, v)
      // `required` of the object says that the key is there; the type of the key says whether it may be null.
      const nullable = !key.required
      delete key.required
      if (Array.isArray(s.required) && s.required.includes(k)) key.required = true
      if (nullable !== !key.required) key.nullable = nullable
      return key
    })
    if (s.additionalProperties !== false) field.additionalProperties = true
  }
  if (type === "array" && s?.items?.type) {
    const { required: notNull, ...item } = fieldFromSchema("item", s.items)
    field.items = notNull ? { ...item, nullable: false } : item
  }
  return field
}

/** Follows a `{ "$ref": "#/definitions/x" }` pointer, which the sheet-json generators use for blocks that repeat. */
function deref(root: any, node: any): any {
  const ref = typeof node?.$ref === "string" ? node.$ref : undefined
  if (!ref?.startsWith("#/")) return node
  const target = ref.slice(2).split("/").reduce((n: any, k: string) => n?.[decodeURIComponent(k)], root)
  if (!target) throw new SheetJsonError(`Unresolved schema reference ${ref}.`)
  return target
}

function blockFromSchema(b: any): BlockDef {
  const name = enumName(b, "Block")
  const entity = b?.properties?.["@entity"]?.enum?.[0]
  const description = typeof b?.description === "string" ? b.description : undefined
  if (entity === "table") {
    const headerItems: any[] = b.properties.header?.items ?? []
    const rowItems: any[] = b.properties.rows?.items?.items ?? []
    const columns = headerItems.map((h, i) => fieldFromSchema(h?.enum?.[0] ?? `column_${i + 1}`, rowItems[i] ?? {}))
    const t: TableDef = { kind: "table", name, columns }
    if (description) t.description = description
    return t
  }
  if (entity === "list") {
    const props: Record<string, any> = b.properties.items?.items?.properties ?? {}
    const items = Object.entries(props).map(([k, v]) => fieldFromSchema(k, v, true))
    const l: ListDef = { kind: "list", name, items }
    if (description) l.description = description
    return l
  }
  throw new SheetJsonError(`Block "${name}" has unknown @entity "${String(entity)}".`)
}

/** True when the value looks like a sheet-json workbook JSON Schema. */
export function isWorkbookSchema(schema: any): boolean {
  return (
    !!schema &&
    typeof schema === "object" &&
    schema.properties?.["@entity"]?.enum?.[0] === "workbook" &&
    Array.isArray(schema.properties?.name?.enum) &&
    !!schema.properties?.sheets?.items?.oneOf
  )
}

export function jsonSchemaToWorkbook(schema: any): WorkbookDef {
  if (!schema || typeof schema !== "object" || !schema.properties) {
    throw new SheetJsonError("Invalid JSON Schema: expected an object with properties.")
  }
  if (!isWorkbookSchema(schema)) throw new SheetJsonError("Invalid workbook schema structure.")
  const name = enumName(schema, "Workbook")
  const sheets: SheetDef[] = (schema.properties.sheets.items.oneOf as any[]).map((raw) => {
    const s = deref(schema, raw)
    const sheet: SheetDef = {
      name: enumName(s, "Sheet"),
      blocks: ((s.properties?.blocks?.items?.oneOf ?? []) as any[]).map((b) => blockFromSchema(deref(schema, b))),
    }
    if (typeof s.description === "string") sheet.description = s.description
    return sheet
  })
  const wb: WorkbookDef = { name, sheets }
  if (typeof schema.description === "string") wb.description = schema.description
  return wb
}

export function parseSchemaText(text: string): WorkbookDef {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch (e) {
    throw new SheetJsonError(`Not valid JSON: ${(e as Error).message}`)
  }
  return jsonSchemaToWorkbook(json)
}

/** Builds an empty data document matching a workbook definition. */
export function createEmptyData(wb: WorkbookDef) {
  return {
    "@entity": "workbook" as const,
    name: wb.name,
    sheets: wb.sheets.map((s) => ({
      "@entity": "sheet" as const,
      name: s.name,
      blocks: s.blocks.map((b) =>
        b.kind === "table"
          ? { "@entity": "table" as const, name: b.name, header: b.columns.map((c) => c.name), rows: [] as any[][] }
          : { "@entity": "list" as const, name: b.name, items: [] as Record<string, any>[] },
      ),
    })),
  }
}

/* ---------- data -> WorkbookDef (inference) ---------- */

export function inferFieldType(values: unknown[]): Pick<FieldDef, "type" | "required"> {
  const nonNull = values.filter((v) => v !== null && v !== undefined && v !== "")
  const out: Pick<FieldDef, "type" | "required"> = { type: "string" }
  if (nonNull.length === 0) return out
  if (nonNull.every((v) => typeof v === "number")) out.type = nonNull.every((v) => Number.isInteger(v)) ? "integer" : "number"
  else if (nonNull.every((v) => typeof v === "boolean")) out.type = "boolean"
  else if (nonNull.every((v) => Array.isArray(v))) out.type = "array"
  else if (nonNull.every((v) => typeof v === "object" && !Array.isArray(v))) out.type = "object"
  return out
}

/** Infers a schema definition from sample data: column types and nullability from the values present. */
export function inferWorkbookDef(data: import("./data").WorkbookData): WorkbookDef {
  return {
    name: data.name,
    sheets: data.sheets.map((s) => ({
      name: s.name,
      blocks: s.blocks.map((b): BlockDef => {
        const bad = (b["@entity"] === "table" ? b.rows : b.items).findIndex((r) => r === null)
        if (bad >= 0) throw new SheetJsonError(`${b["@entity"] === "table" ? "Row" : "Item"} ${bad + 1} of "${b.name}" in "${s.name}" is null.`)
        if (b["@entity"] === "table") {
          return {
            kind: "table",
            name: b.name,
            columns: b.header.map((h, i) => ({ name: h, ...inferFieldType(b.rows.map((r) => r[i])) })),
          }
        }
        const byKey = new Map<string, unknown[]>()
        for (const item of b.items) for (const [k, v] of Object.entries(item)) byKey.set(k, [...(byKey.get(k) ?? []), v])
        return { kind: "list", name: b.name, items: [...byKey].map(([k, vals]) => ({ name: k, ...inferFieldType(vals) })) }
      }),
    })),
  }
}
