---
description: Check a sheet-json workbook against a schema and explain the problems
argument-hint: <workbook file> [schema file]
---

Validate: $ARGUMENTS

1. Resolve the files. Use `file_list` if a name is missing. If no schema is given, look for one with the same base name (`x.data.json` and `x.schema.json`) and confirm it with the person if there is any doubt. Workbooks are not linked to schemas, so the schema must be named.
2. Call `workbook_validate` with `file` and `schema_file`.
3. Summarize the result: the problem count, then the problems grouped by sheet and block, each with row, column and message. Row numbers are zero-based in the tool, so say "row 3 (the 4th row)" for clarity.
4. For each group, say what the cause probably is (wrong type, missing required value, pattern, range) and the smallest fix. Fix data with `workbook_update_rows` or `workbook_update_items` only if the person asks.
