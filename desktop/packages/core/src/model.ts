/** Schema-builder model: what a user designs. Serialises to/from a sheet-json JSON Schema. */

export type FieldType = "string" | "number" | "integer" | "boolean" | "object" | "array"
export type FieldFormat = "Long" | "BigDecimal"
export const FIELD_FORMATS: FieldFormat[] = ["Long", "BigDecimal"]

export interface FieldDef {
  name: string
  type: FieldType
  format?: FieldFormat
  description?: string
  examples?: string[]
  pattern?: string
  minLength?: number
  maxLength?: number
  minimum?: number
  maximum?: number
  enum?: string[]
  /** Not nullable: the value must be filled in. Off by default, so every field is optional (null allowed) unless marked required. */
  required?: boolean
  /**
   * Only for a key of an object, where "must be present" (`required`) and "may be null" are separate rules. Unset, the two go
   * together as in a table: a required key is not null, any other key may be.
   */
  nullable?: boolean
  /** For an `object` field: its keys and their rules. Not set means any object is allowed. */
  properties?: FieldDef[]
  /** For an `object` field with `properties`: other keys are allowed too. Unset: only the listed keys. */
  additionalProperties?: boolean
  /** For an `array` field: the rules of each item. Not set means items of any type. */
  items?: FieldDef
}

export interface TableDef {
  kind: "table"
  name: string
  description?: string
  columns: FieldDef[]
}

export interface ListDef {
  kind: "list"
  name: string
  description?: string
  items: FieldDef[]
}

export type BlockDef = TableDef | ListDef

export interface SheetDef {
  name: string
  description?: string
  blocks: BlockDef[]
}

export interface WorkbookDef {
  name: string
  description?: string
  sheets: SheetDef[]
}

export const FIELD_TYPES: FieldType[] = ["string", "number", "integer", "boolean", "object", "array"]

/** The rules of the items of an array that holds values of one type. */
export const arrayItems = (type: FieldType): FieldDef => ({ name: "item", type, nullable: false })

export function newField(name = ""): FieldDef {
  return { name, type: "string" }
}

export function newWorkbook(name = "new_workbook"): WorkbookDef {
  return {
    name,
    sheets: [
      {
        name: "sheet_1",
        blocks: [{ kind: "table", name: "table_1", columns: [newField("column_1")] }],
      },
    ],
  }
}

/** sheet-json names are snake_case identifiers; this makes a best-effort conversion. */
export function toIdentifier(input: string): string {
  return input
    .trim()
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase()
}
