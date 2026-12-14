---
description: Design a sheet-json schema from a description or a sample file, and optionally open a PR with it
argument-hint: <what the workbook holds, or a path to a sample file>
---

Design a sheet-json schema for: $ARGUMENTS

1. Use the `sheet-json-schema-author` skill (it loads `sheet-json-format`). If the input is a messy spreadsheet report, use `sheet-json-from-xlsx` instead.
2. Build the schema with the `sheet-tools` MCP tools (`schema_create`, `schema_add_table`, `schema_add_list`, `schema_add_fields`), then show it with `schema_get`.
3. Ask which parts are required. Fields are optional by default.
4. Offer next steps, and do not take them unasked: sample data (`/sheet-builder:sample-data`), typed classes (`sheet-json-schema-to-code`), a pull request.
5. If the person wants a pull request: save the schema into the repo with `file_save_as`, push a branch, and open the PR with the GitHub connector's `create_pull_request` (or `gh`, if the connector is not connected). Follow the repository's branch and PR rules.
