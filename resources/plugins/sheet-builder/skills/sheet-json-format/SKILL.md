---
name: sheet-json-format
description: Reference for the sheet-json format (Workbook > Sheet > Block, tables, lists, @entity, naming, dates, null cells, schema and data file names). Use whenever you read, write, validate or explain sheet-json, or when another sheet-builder skill needs the rules.
---

# sheet-json format

Sheet JSON is plain, typed JSON that keeps the shape of a spreadsheet. Source of truth: the repo `README.md`, `desktop/packages/core/src` (`data.ts`, `schema.ts`, `validate.ts`) and `lib/nodejs/in-org-quicko-sheet-core`.

## Hierarchy

```
Workbook
└── Sheet[]
    └── Block[]
        ├── Table  header: [col, ...]   rows: [[value, ...], ...]
        └── List   items:  [{key: value}, ...]
```

- A **workbook** holds sheets, a **sheet** is a tab, and a **block** is one table or list on that sheet. Block order is meaningful.
- Every node has `@entity` (`workbook`, `sheet`, `table` or `list`), a `name`, and optional `metadata` (key-value annotations). `@entity` is the discriminator a deserializer uses to pick the type. `name` is how code finds the node.

```json
{
  "@entity": "workbook",
  "name": "capital_gains_workbook",
  "sheets": [
    {
      "@entity": "sheet",
      "name": "equity_sheet",
      "blocks": [
        {
          "@entity": "table",
          "name": "trades_table",
          "header": ["symbol", "quantity", "sell_value", "sell_date_epoch"],
          "rows": [["INFY", 50, 81250.0, 1717200000000], ["TCS", 10, null, 1719792000000]]
        },
        { "@entity": "list", "name": "summary_list", "items": [{ "assessment_year": "2025-26" }, { "short_term_gain": 11050.0 }] }
      ]
    }
  ]
}
```

## Tables

- `header` is an array of column names, written once. Each row is an array; a value belongs to the column at the same index.
- Every row has exactly as many cells as the header. An empty cell is `null`, never omitted and never `""`.
- Use a table for repeating records: trades, transactions, settlements.

## Lists

- `items` is an array of **single-key** objects: `{"currency": "INR"}`. The key reads like a label in column A and the value like the cell beside it. The value is a string, a number, a boolean, `null`, or an array of these. It is never an object, and an array never contains an object or an array.
- Use a list for named, one-off values: totals, report parameters, a taxpayer profile.
- Keys are unique within a list and keep their order.

## Naming

Names are snake_case identifiers, with a suffix that says what the node is:

| Node | Pattern | Example |
|---|---|---|
| workbook | `<topic>_workbook` | `capital_gains_workbook` |
| sheet | `<topic>_sheet` | `equity_sheet` |
| table | `<topic>_table` | `trades_table` |
| list | `<topic>_list` | `summary_list` |

The suffix matters. The xlsx converter decides that a block is a List when its name ends in `list` (case-insensitive), and everything else is read as a Table. So never end a table's name in `list`, and always end a list's name in `list`. Column names and list keys are snake_case too (`buy_value`, `short_term_gain`). `desktop/packages/core` offers `toIdentifier()` for the conversion.

## Values and types

- JSON types only: string, number, boolean, null, plus object and array for nested values.
- Money stays a number with its real decimals (`11050.00`). Do not store it as a formatted string. The Java side reads decimals as `BigDecimal`.
- **Dates are epoch milliseconds.** A column or list key whose name contains `epoch` (for example `sell_date_epoch`) holds a number. The xlsx converter turns exactly those into ISO-8601 strings with an offset (time zone `Asia/Kolkata`) in the spreadsheet, and back.
- Keep identifiers with leading zeros (PAN, folio numbers, ISINs) as strings.

## Schema files

A schema is a draft-07 JSON Schema in a fixed shape (the same one Sheet Tools and the generators use):

- Workbook: `properties.name.enum = [name]`, `properties["@entity"].enum = ["workbook"]`, `properties.sheets.items.oneOf = [sheet schema, ...]`.
- Sheet: the same, with `properties.blocks.items.oneOf = [block schema, ...]`.
- Table block: `header` is a fixed-length `items` array of `{type: "string", enum: [columnName]}`, and `rows.items.items` is one field schema per column.
- List block: `items.items.properties` maps each key to its field schema, with `additionalProperties: false`.
- A repeated block may be a `{"$ref": "#/definitions/<name>"}`.
- **Optional is the default.** An optional field is `"type": ["string", "null"]`. A required field is just `"type": "string"`. In the Sheet Tools model this is the `required` toggle, off by default.
- Field rules: `type` (`string`, `number`, `integer`, `boolean`, `object`, `array`), `format` (`long` or `bigdecimal`), `description`, `examples`, `enum`, `pattern`, `minLength`, `maxLength`, `minimum`, `maximum`. An `object` field can have `properties` (its keys, each with the same rules), `required` (the keys that cannot be null) and `additionalProperties: false`. With no `properties`, any object is allowed. An `array` field can have `items` (the rules of each item). With no `items`, items of any type are allowed.

## File names

| Kind | Name |
|---|---|
| Schema | `<name>.schema.json` |
| Data / workbook | `<name>.data.json` (a plain `.json` still opens as data) |

Schema and data are separate, unlinked files. Check data against a schema by naming the schema explicitly.

## Sheet Tools MCP server

When the `sheet-tools` MCP server is connected, its tools are named `mcp__sheet-tools__<tool>`. There are 34, in three groups. Prefer them over hand-editing JSON, because they keep the files valid.

- **file_**: `file_list`, `file_open`, `file_save_as`, `file_delete`.
- **schema_**: `schema_create`, `schema_get`, `schema_update_workbook`, `schema_add_sheet`, `schema_update_sheet`, `schema_remove_sheet`, `schema_add_table`, `schema_update_table`, `schema_remove_table`, `schema_add_list`, `schema_update_list`, `schema_remove_list`, `schema_add_fields`, `schema_update_field`, `schema_remove_fields`.
- **workbook_**: `workbook_create`, `workbook_get`, `workbook_read_block`, `workbook_find`, `workbook_validate`, `workbook_add_rows`, `workbook_update_rows`, `workbook_remove_rows`, `workbook_move_rows`, `workbook_import_csv`, `workbook_export_csv`, `workbook_add_items`, `workbook_update_items`, `workbook_remove_items`, `workbook_move_items`.

Rules of the server that shape every workflow:

1. A workbook is only created from a schema (`workbook_create` with `schema_file`), and starts with headers and no rows.
2. A workbook's structure (sheets, blocks, columns, keys) cannot be edited. Only rows and items can. To change structure, change the schema and create the workbook again.
3. Schema and workbook are not linked afterwards. `workbook_validate` needs `schema_file`.
4. Row and item indexes are zero-based. `workbook_add_rows` and `workbook_add_items` take up to 5000 per call.
5. Destructive tools, and any file access outside the workspace, ask the person for confirmation in the app.
6. Over stdio the server refuses those unless it was started with `--yes`. If a call is refused, tell the person and stop; do not look for a workaround.

If the server is not connected, edit the JSON files directly and follow the shapes above.

## Libraries

- Node: `@in-org-quicko/sheet-core` (zod beans `Workbook`, `Sheet`, `Table`, `List`, `Item`, each a schema and a type with the same name; util classes `WorkbookUtil`, `SheetUtil`, `TableUtil`, `ListUtil`, `ItemUtil`; `WorkbookUtil.fromXlsx(buffer)`, `WorkbookUtil.toXlsx(workbook)`).
- Java: `in.org.quicko.sheet:core` (Jackson `JsonMapper`, `WorkbookUtil.toExcel`).
- Generators: `@in-org-quicko/sheet-generator` (CLI) and `in.org.quicko.sheet:generator` (Maven plugin). See the `sheet-json-schema-to-code` skill.
