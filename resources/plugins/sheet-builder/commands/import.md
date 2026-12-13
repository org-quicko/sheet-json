---
description: Turn a spreadsheet report (.xlsx or .csv) into a sheet-json schema and a data file
argument-hint: <path to .xlsx or .csv>
---

Import: $ARGUMENTS

Use the `sheet-json-from-xlsx` skill (it loads `sheet-json-format` and `sheet-json-schema-author`). Build the schema with `schema_*` tools, create the workbook with `workbook_create`, fill it with `workbook_add_rows` and `workbook_add_items`, and finish with `workbook_validate`, which must report no problems. For CSV into an existing table, `workbook_import_csv` is the right tool. Report what you guessed (header rows, types, list or table) so the person can correct it.
