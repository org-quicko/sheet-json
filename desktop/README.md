# Sheet Tools: desktop and web

A keyboard-first workbench for sheet-json: design workbook schemas, then open, validate and edit data against them.
One codebase, two shells:

```
packages/core     pure TypeScript: schema model, JSON Schema import/export, validation (no DOM, no Electron)
packages/mcp      MCP server (tools), localhost HTTP transport and a stdio CLI, plus the workspace file layer
packages/ui       React + Tailwind + shadcn-style components: workbench, schema builder, data grid, command palette
apps/web          Vite SPA. Files live in browser storage (IndexedDB)
apps/desktop      Electron shell. Files live in a workspace folder (default ~/Documents/Sheet Tools)
```

The existing Next.js app in `frontend/nextjs/org-quicko-sheet-tools` is untouched.

## Develop

Requires Node 22+ and pnpm 10.

```bash
cd desktop
pnpm install
pnpm dev:web        # http://localhost:5173
pnpm dev:desktop    # Electron with hot reload
pnpm typecheck && pnpm test && pnpm build
```

**"Electron uninstall" error?** pnpm blocks dependency install scripts by default, so Electron's binary was never downloaded. The repo now allow-lists `electron` and `esbuild` (in `package.json` and `pnpm-workspace.yaml`), but if you installed before pulling this, run `pnpm install --force` or `pnpm setup:electron` once, then `pnpm dev:desktop`.

Set `SHEET_TOOLS_WORKSPACE=/some/folder` to point the desktop app at a different workspace for testing.

## Files

Schemas are saved as sheet-json JSON Schema files named `<workbook>.schema.json`; every other `.json` file is a data
workbook. A data file is validated against the schema whose workbook `name` matches. The JSON Schema output is the same
shape as the existing Sheet Tools site produces, so files are interchangeable.

## Keyboard

Press `?` in the app for the full list. Highlights: `Cmd/Ctrl+K` command palette, `Cmd/Ctrl+P` go to file or block,
`F8` next problem, `Cmd/Ctrl+Enter` insert row, `Alt+N` add field, `Cmd/Ctrl+S` save, `Cmd/Ctrl+Z` undo.

## Security model (desktop)

The renderer is sandboxed (`contextIsolation`, no Node integration, strict CSP). It reaches the disk only through a small
typed IPC surface that accepts bare `*.json` file names inside the workspace folder; paths are validated in the main process.

## MCP server

The desktop app can run a local MCP server over the workspace folder. It is **off by default**: switch it on from the
sidebar card or the command palette ("Start or stop the MCP server"). It listens on `127.0.0.1:7421` only, requires a
bearer token, and rejects browser origins.

**Safety model.** Read tools always work. Every tool that changes a file is blocked until you turn on **Allow writes**.
On top of that the app asks you (a native dialog) before: overwriting a file, any `remove_*` or `delete_*`, removing table
columns, and every import or export that touches a path outside the workspace (the dialog names the exact path).

**Tools** (29, named `verb_entity`; rows, items and indexes are zero-based):

| Area | Read | Change |
| --- | --- | --- |
| Workbooks (data files) | `list_workbooks`, `get_workbook` | `create_workbook`, `update_workbook` (rename), `delete_workbook` |
| Sheets | | `add_sheet`, `update_sheet` (rename), `remove_sheet` |
| Tables | `read_block` | `add_table`, `update_table` (rename, rename/add/remove columns), `remove_table`, `add_rows`, `update_rows`, `remove_rows` |
| Lists | `read_block` | `add_list`, `update_list` (rename), `remove_list`, `add_items`, `update_items`, `remove_items` |
| Search and check | `find`, `validate_data` | |
| Schemas | `get_schema` | `create_schema` (infer from data) |
| File system | | `import_workbook`, `export_workbook` (JSON), `import_csv`, `export_csv` |

Edits convert values to the column type when a schema exists and return the validation problems for what they touched.
The sidebar card copies the connect command for Claude Code and a config snippet for Claude Desktop, and shows recent tool
calls. Files edited through MCP appear live in the app.

Without the desktop app you can run the same tools over stdio against any folder:

```bash
pnpm --filter @sheet-tools/mcp stdio -- --workspace /path/to/folder [--allow-writes] [--yes]
```

There is no human in a stdio session to click Allow, so confirmations are refused unless you pass `--yes` to approve them up front.

## Roadmap

Generators (Excel/JSON to schema, schema to TypeScript), packaging with signing, and auto-update.
