# sheet-builder

A Claude Code plugin for working with [sheet-json](../../../README.md).

This first version ships skills only. Later versions will add the GitHub connector and the Sheet Tools MCP server (`desktop/packages/mcp`) as plugin components.

| Skill | Use it to |
|---|---|
| `sheet-json-format` | Look up the format: workbook, sheet, table, list, `@entity`, naming, dates. The other skills load it. |
| `sheet-json-schema-author` | Design a schema from a description or a sample report. |
| `sheet-json-from-xlsx` | Turn a messy real-world report into a schema plus a `*.data.json`. |
| `sheet-json-to-xlsx` | Export a workbook to `.xlsx`, one tab per sheet, with a lossless round trip. |
| `sheet-json-schema-to-code` | Generate typed TypeScript or Java classes from a schema. |
| `sheet-json-synthesize` | Generate realistic sample workbooks from a schema: happy path, edge cases or deliberately invalid data. Deterministic, checked with `workbook_validate`. |
| `sheet-json-test-author` | Write tests that feed sheet-json in and assert sheet-json out: golden files, row-level assertions, rejection cases (TypeScript and Java). |

## Try it locally

```bash
claude --plugin-dir resources/plugins/sheet-builder
```

Skills that can use the Sheet Tools MCP server say so and fall back to plain files when it is not connected. To connect it, open the Sheet Tools desktop app and use the **Claude Code** button in its sidebar.
