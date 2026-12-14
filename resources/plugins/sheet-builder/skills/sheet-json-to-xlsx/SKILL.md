---
name: sheet-json-to-xlsx
description: Export a sheet-json workbook (*.data.json) to an .xlsx file, one tab per sheet and blocks laid out top to bottom, so it converts back without loss. Use when someone wants a spreadsheet download of sheet-json data.
---

# sheet-json to xlsx

Load `sheet-json-format` first. This skill follows the layout of the real converter, `WorkbookConverter` in `lib/nodejs/org-quicko-sheet-core/src/converters/WorkbookConverter.ts` (Java: `WorkbookUtil.toExcel`). Matching it is what makes the round trip lossless, so do not improvise a different layout.

## Layout

- Each **sheet** becomes a **tab**. Tab names are limited to 31 characters, so the converter keeps the last 31 characters of the sheet name (after the last `.` if there is one). Warn the person if two sheet names collide after trimming.
- Blocks are stacked **top to bottom** in order, in column A, separated by empty rows. The library leaves two empty rows between blocks. The reader accepts one or more, so any blank gap reads back correctly.
- **Table**: row 1 is the block name (`trades_table`), row 2 is the header, then one spreadsheet row per data row.
- **List**: row 1 is the block name (`summary_list`), then one row per item: the key in column A and the value in column B.
- Columns and keys whose name contains `epoch` hold epoch milliseconds in JSON. In the spreadsheet they are ISO-8601 text with an offset, in `Asia/Kolkata` (`2024-06-01T00:00:00+05:30`). Reading converts them back.
- `null` is an empty cell. Workbook name goes in the file's Title property.
- No styles, widths or formulas. The format carries data only, so say so if the person expects formatting.

## Steps

1. **Read the workbook.** With the `sheet-tools` MCP server (`mcp__sheet-tools__<tool>`): `file_list` to find it (or `file_open` with an absolute path), `workbook_get` for the outline, then `workbook_read_block` (`offset`, `limit` up to 500) for rows. Check it against its schema with `workbook_validate` (`schema_file` is required) first, because invalid data exports without complaint. Without the server, read the `*.data.json` file directly. The server has no xlsx export, so step 2 does the conversion.
2. **Pick the converter**, best first:
   - Node: `@org-quicko/sheet` has `Workbook.toXlsx(workbook)`, which returns a SheetJS workbook. Write it with `XLSX.writeFile`. Load the JSON with `plainToInstance(Workbook, json)` from `class-transformer` (with `reflect-metadata` imported). This is the exact layout above.
   - Java: `WorkbookUtil.toExcel(workbook)` returns an `XSSFWorkbook`.
   - Neither available: write the layout yourself with a short script using `openpyxl` (Python) or `xlsx` (Node), following the rules above to the letter, and say you did.
3. **Write the file** next to the source as `<name>.xlsx`, unless the person names a path. Do not overwrite an existing file without asking.
4. **Verify the round trip** when the Node library is available: read the file back with `Workbook.fromXlsx(buffer)`, serialise with `instanceToPlain`, and compare with the original JSON. Report differences instead of hiding them.

## When one table is enough

For a single table or list, `workbook_export_csv` writes it to a CSV file (a list becomes key,value rows). Use it when the person only needs CSV, or as the input to a spreadsheet tool. It asks for confirmation naming the path.

## Round-trip limits to tell the person about

- A table whose name ends in `list` is read back as a list. Rename it in the schema first.
- A list value that is `null` or a list key with no value is dropped on read, because the reader skips rows where either cell is empty.
- Text cells that look like dates may convert on read. Keep identifiers as text and name date columns with `epoch`.
- Header cells that are not strings are skipped on read, and a block must have at least one non-empty row to exist.
- Empty tables (header, no rows) survive. Empty sheets do not.
