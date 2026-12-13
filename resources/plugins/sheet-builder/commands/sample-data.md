---
description: Generate sample workbooks (happy path, edge cases or invalid) from a sheet-json schema
argument-hint: <schema file> [happy|edge|invalid] [rows]
---

Generate sample data for: $ARGUMENTS

Use the `sheet-json-synthesize` skill. If no schema is named, run `file_list` (`mcp__sheet-tools__file_list`) and ask which one. Default to the `happy` mode and a seed of 42. Every file must pass `workbook_validate` (happy and edge) or fail only where planted (invalid). Report the files, the seed and the row counts.
