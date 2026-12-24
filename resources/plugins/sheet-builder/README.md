# sheet-builder

A Claude Code plugin for working with [sheet-json](../../../README.md).

Skills, slash commands, a reviewer agent and the Sheet Tools MCP server (bundled, so only Node is needed) for designing and building products on sheet-json.

| Skill | Use it to |
|---|---|
| `sheet-json-format` | Look up the format: workbook, sheet, table, list, `@entity`, naming, dates. The other skills load it. |
| `sheet-json-schema-author` | Design a schema from a description or a sample report. |
| `sheet-json-from-xlsx` | Turn a messy real-world report into a schema plus a `*.data.json`. |
| `sheet-json-to-xlsx` | Export a workbook to `.xlsx`, one tab per sheet, with a lossless round trip. |
| `sheet-json-schema-to-code` | Generate typed TypeScript or Java classes from a schema. |
| `sheet-json-synthesize` | Generate realistic sample workbooks from a schema: happy path, edge cases or deliberately invalid data. Deterministic, checked with `workbook_validate`. |
| `sheet-json-test-author` | Write tests that feed sheet-json in and assert sheet-json out: golden files, row-level assertions, rejection cases (TypeScript and Java). |

## Commands

| Command | Does |
|---|---|
| `/sheet-builder:new-schema` | Design a schema from a description or sample, optionally open a PR |
| `/sheet-builder:sample-data` | Generate happy, edge or invalid workbooks from a schema |
| `/sheet-builder:write-tests` | Write tests with sheet-json in and out |
| `/sheet-builder:validate` | Check a workbook against a schema and explain the problems |
| `/sheet-builder:import` | Turn an `.xlsx` or `.csv` report into a schema plus data |

The `sheet-json-reviewer` agent reviews schema and data changes read-only, including pull requests.

## The MCP server

`.mcp.json` starts the **Sheet Tools** server (34 tools: `file_*`, `schema_*`, `workbook_*`) over stdio with plain `node`. The server is bundled into `server/sheet-tools-mcp.mjs`, so there is nothing to install.

- **Workspace.** It works on a flat folder, `./sheet-json` in the project by default. Set `SHEET_TOOLS_WORKSPACE` to use another folder.
- **Approvals.** No one is attached to a stdio session to click Allow, so deletes and writes outside the workspace are declined. This includes `file_save_as` to a path in your repo. To approve them up front, change `.mcp.json` to add `"--yes"` to `args`.
- **Desktop app.** The Sheet Tools desktop app keeps its files in its own storage (IndexedDB), not in a folder. To edit those files, connect to the app's own MCP server: the **Claude Code** button in the app's sidebar copies the connect command.
- **Rebuild the bundle** after changing `desktop/packages/mcp`: `cd desktop && pnpm build:plugin-mcp`, then commit `server/sheet-tools-mcp.mjs`.

## GitHub

The plugin does not ship a GitHub server, because it would need a token and most teams already have one. Commands and the reviewer agent use the GitHub connector's tools when it is connected (`pull_request_read`, `get_file_contents`, `create_pull_request`) and fall back to `gh api` when it is not. Connect the GitHub connector in Claude, or run `gh auth login`. Follow the target repository's branch and pull request rules.

## Try it locally

```bash
claude --plugin-dir resources/plugins/sheet-builder
```

Skills use the Sheet Tools MCP tools when the server is connected and fall back to plain files when it is not.

## Swapping the server

Everything that starts the server lives in `.mcp.json`, and skills only name tools. A different launcher (for example a CLI built on `@sheet-tools/core`) can replace the `node` command there without touching a skill, as long as it serves the same tool names.
