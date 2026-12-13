---
name: sheet-json-synthesize
description: Generate realistic, schema-valid sample workbooks (*.data.json) from a sheet-json schema, as a happy path, edge cases or deliberately invalid data for negative tests. Deterministic and checked with workbook_validate. Use when someone needs fixtures, demo data or test input for sheet-json.
---

# Synthesize sample workbooks

Load `sheet-json-format` first. Input is a `*.schema.json`. Output is one or more `*.data.json` files that fit it, or, on request, files that break it in a known way.

Never invent the structure. Sheets, tables, columns and list keys come from the schema through `workbook_create`, which is the only way the server makes a workbook. This skill only fills rows and items.

## 1. Read the schema

With the `sheet-tools` MCP server (`mcp__sheet-tools__<tool>`):

1. `file_list` to find the schema, or `file_open` with its absolute path.
2. `schema_get` (format `outline`) lists every block with each field's type, `required`, `format`, `enum`, `pattern`, length and range rules. Read all of it before generating anything.

Without the server, read the schema file and follow the shapes in `sheet-json-format`.

Ask the person only what the schema cannot tell you: the domain (a broker P&L, a bank statement), how many rows, and which of the three modes below they want. Default to 10 to 20 rows per table, and the happy path.

## 2. Pick a mode

| Mode | Goal | Output file |
|---|---|---|
| `happy` | Typical, fully valid data | `<name>.happy.data.json` |
| `edge` | Valid, but at the limits of every rule | `<name>.edge.data.json` |
| `invalid` | Valid except one deliberate fault per file | `<name>.invalid-<fault>.data.json` |

Several modes can be asked for at once. Each gets its own file.

## 3. Create the empty workbook

`workbook_create` with `schema_file` and `file` set to the output name. It starts with headers and no rows. To make a second file for another mode, call it again with a different `file`.

## 4. Generate values

Be deterministic. Fixtures that change on every run make diffs and tests flaky, so:

- Use a fixed seed (default `42`) and a small seeded generator (mulberry32) in a throwaway script outside the repo, or work out values by hand for small tables. Write down the seed in the reply.
- Never use the current time. Use a fixed base date and offsets from it.

Value rules, by the schema:

| Schema says | Generate |
|---|---|
| `string` with `enum` | Cycle through the enum values |
| `string` with `pattern` | A value that matches the pattern, such as a PAN `ABCDE1234F` or an ISIN `INE009A01021` |
| `string` with `minLength` or `maxLength` | Lengths inside the range, edges for `edge` |
| `number` or `integer` | Inside `minimum` and `maximum`. Money keeps two decimals (`81250.50`), never a formatted string |
| `format: BigDecimal` or `Long` | Same numbers, with the decimals or magnitude the format implies |
| name contains `epoch` | Epoch milliseconds from the fixed base date |
| identifiers with leading zeros (folio, account, ISIN) | Strings, never numbers |
| optional field (`["string","null"]`) | Mostly filled, with a few `null` cells so readers meet them |

Keep the data believable and related: a sell date after its buy date, `sell_value - buy_value` equal to the gain column, totals in a list equal to the sum of the table. Use Indian context where it fits (INR, assessment year `2025-26`, symbols like `INFY`, `TCS`).

Mode specifics:

- **happy**: every required field filled, nothing at a limit, one block with a single row if the schema has several.
- **edge**: add an empty table (zero rows) in a copy of the file, a row of all optional `null`s, strings at exactly `minLength` and `maxLength`, numbers at exactly `minimum` and `maximum`, every `enum` value, unicode and long text where there is no `maxLength`, and 5000-row tables only if asked.
- **invalid**: one fault per file, named in the file name: `missing-required` (null in a required column), `wrong-type` (a string in a number column), `enum` (a value outside the enum), `pattern`, `too-long`, `out-of-range`. Pick the faults the schema can actually produce. Record the expected location (sheet, block, row, column) next to the fixture, because the tests need it (see `sheet-json-test-author`).

## 5. Fill and check

1. `workbook_add_rows` (table) and `workbook_add_items` (list) with `schema_file` set, in batches of up to 5000. An item is a single-key object such as `{"currency": "INR"}`. Passing `schema_file` converts values to the column types and returns the problems for the rows just added. The rows are saved even when they have problems, which is how `invalid` files are made.
2. `workbook_validate` with `schema_file` on each finished file.
   - `happy` and `edge` must report `problemCount: 0`. Fix the data and re-run, never loosen the schema.
   - `invalid` must report exactly the faults you planted, at the locations you expected, and nothing else. If an extra problem shows up, the fixture is more broken than intended, so fix it.
3. `workbook_read_block` on a few blocks and read the data once, looking for values that look fake or unrelated.

Without the server, write the JSON by hand in the shapes from `sheet-json-format` and run the validator the project uses.

## 6. Save and report

`file_save_as` with `to` set to an absolute path puts each file next to the tests, for example `src/test/resources/fixtures/` or `test/fixtures/`. Leave the workspace copy alone. The workspace is a flat folder, so this is the only way to place a file elsewhere. Over stdio the server declines writes outside the workspace unless it was started with `--yes`. If `file_save_as` is declined, do not look for a workaround: tell the person, and give them the `cp` command from the workspace file to the fixtures folder.

Reply with the files, the seed, the row counts per table, and for each invalid file the one fault it holds and where. Do not paste the data.

## Do not

- Do not copy real customer data, real PANs or real account numbers. Use made-up values that only look right (`ABCDE1234F`).
- Do not edit a workbook's structure. If a block is missing, the schema is the thing to change (`sheet-json-schema-author`), then create the workbook again.
- Do not use `workbook_import_csv` unless the person gave you a CSV. It is for their data, not for generated data.
