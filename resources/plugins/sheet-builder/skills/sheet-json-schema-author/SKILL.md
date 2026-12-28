---
name: sheet-json-schema-author
description: Design a sheet-json schema (*.schema.json) from a plain-language description or a sample report, deciding which parts become tables and which become lists. Use when someone wants to model a report, statement or dataset as a sheet-json workbook.
---

# Author a sheet-json schema

Load the `sheet-json-format` skill first for the shapes and naming rules.

## Inputs

A description ("a broker P&L with trades and a summary"), a sample file (xlsx, csv, json), or both. If the sample is a messy spreadsheet, use `sheet-json-from-xlsx`, which builds the schema and the data together.

## Steps

1. **Find the blocks.** Split the report into the things a person would see as separate regions.
2. **Choose table or list for each block** with the rules below.
3. **Group blocks into sheets** the way the report does. Blocks that belong together (a table and its totals) share a sheet. Unrelated topics get their own sheet.
4. **Name everything**: `<topic>_workbook`, `<topic>_sheet`, `<topic>_table`, `<topic>_list`.
5. **Define each field**: name, type, and only the rules the source really supports.
6. **Show the outline to the person before writing files**, for anything larger than one sheet. The outline is sheets, then blocks with their kind, then fields with type. Ask about choices you could not settle from the source.
7. **Write the schema** and check it (see below).

## Table or list

| Question | Table | List |
|---|---|---|
| Many records with the same fields? | yes | no |
| One value per name (a total, a parameter)? | no | yes |
| Number of entries grows with the data? | yes | no, it is fixed by the schema |
| Would you filter, sort or sum a column? | yes | no |

Common cases: trades, transactions, holdings, line items → table. Report period, taxpayer name, totals, run parameters → list. A single-row table is almost always a list in disguise. A list with two entries that share a shape and repeat (`buy_value`, `sell_value`, per asset class) is usually a table.

## Fields

- **Optional by default.** Leave `required` off unless the source guarantees a value in every row, such as an id. A wrong "required" breaks valid data, and a missing one costs nothing.
- Types: `string`, `number`, `integer`, `boolean`, `object`, `array`. Use `integer` only for counts and ids. Quantities of units or shares can be fractional, so use `number`.
- Money: `number`, add `"format": "BigDecimal"` when exact decimals matter (tax work). Large integer ids or amounts in whole units: `"format": "Long"`.
- Dates: a `number` field whose name contains `epoch` (`sell_date_epoch`), in epoch milliseconds. A date column without `epoch` in its name stays a plain string and does not convert in the xlsx round trip.
- Add `enum` for closed sets (`"STCG"`, `"LTCG"`), `pattern` for ids with a known format (PAN `[A-Z]{5}[0-9]{4}[A-Z]`), `description` where a name is not self-explanatory, and `examples` sparingly. Do not invent `minimum`, `maximum` or length limits the source does not state.
- Names are snake_case, unit-bearing where helpful (`buy_value`, not `bv`). A table needs unique column names, and a list needs unique keys.

## Writing it

Use the `sheet-tools` MCP server tools (`mcp__sheet-tools__<tool>`) so the file is always valid. Do not hand-write the JSON Schema when the server is connected.

1. `file_list` to see what already exists, so you extend instead of duplicating. `file_open` brings in a schema from elsewhere on disk.
2. `schema_create` with `file` (`<name>.schema.json`), `name` and the sheet names. Add sheets later with `schema_add_sheet`.
3. `schema_add_table` and `schema_add_list` per sheet. Each takes `fields` (name, type, required, description, format, pattern, enum, minimum, maximum, min_length, max_length, examples, keys, item_type). For an `object` field, `keys` lists the keys of the object, each with the same rules as a field. Leave `keys` out to allow any object. For an `array` field, `item_type` is the type of every item. Leave it out to allow items of any type.
4. `schema_get` with format `outline` to review it, or `json_schema` for the raw draft-07 text.
5. Corrections: `schema_update_field`, `schema_add_fields`, `schema_remove_fields`, `schema_update_table`, `schema_update_list`, `schema_update_sheet`, `schema_update_workbook` (renames and descriptions), and `schema_remove_table`, `schema_remove_list`, `schema_remove_sheet`.
6. `workbook_create` with `schema_file` to produce an empty `*.data.json` so the person can see the layout.
7. If sample data exists, add its rows (`workbook_add_rows`, `workbook_add_items`) with `schema_file` set, then `workbook_validate`. The problems it reports show where the schema is wrong (a type too strict, an enum too small), so fix the schema and recreate the workbook.
8. `file_save_as` to copy the schema to a project folder when the person wants it outside the workspace.

Without the server, write the draft-07 shape from `sheet-json-format` directly. Optional fields are `["<type>", "null"]`. Read it back and check that every header name matches its column schema position.

## Check before finishing

- Every block name has the right suffix, and no table name ends in `list`.
- Names are unique within their parent.
- No field is `required` without evidence.
- The person has seen the outline and agreed to any table-or-list call that was a close one.
