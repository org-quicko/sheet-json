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

Schemas are saved as sheet-json JSON Schema files named `<workbook>.schema.json`; data files are named `<name>.data.json` (a plain `.json` still opens as data). Use **Open file…** (Ctrl/Cmd+O) to open any schema or data file from disk and **Save** / **Save as…** (Ctrl/Cmd+Shift+S) to write it back; new files stay untitled until saved. Side panels resize by dragging their edge (double-click to reset). Every other `.json` file is a data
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

**Tools** (42), in three groups named by prefix. Rows, items and indexes are zero-based.

| Group | What it does | Tools |
| --- | --- | --- |
| `file_*` (4) | Workspace files | `file_list`, `file_delete`, `file_import`, `file_export` (JSON, either kind, from or to any path) |
| `schema_*` (15) | Edit schema definitions | `schema_get` (outline or JSON Schema), `schema_create` (empty or inferred from data), `schema_update_workbook`, `schema_add_sheet` / `_update_sheet` / `_remove_sheet`, `schema_add_table` / `_update_table` / `_remove_table`, `schema_add_list` / `_update_list` / `_remove_list`, `schema_add_fields` / `_update_field` / `_remove_fields` (columns of a table, keys of a list, with type and rules) |
| `data_*` (23) | Edit and read data | `data_get_workbook`, `data_create_workbook` (empty or from a schema), `data_update_workbook`, `data_add_sheet` / `_update_sheet` / `_remove_sheet`, `data_add_table` / `_update_table` / `_remove_table`, `data_add_rows` / `_update_rows` / `_remove_rows`, `data_add_list` / `_update_list` / `_remove_list`, `data_add_items` / `_update_items` / `_remove_items`, `data_read_block`, `data_find`, `data_validate`, `data_import_csv`, `data_export_csv` |

Schema tools never change data files and data tools never change schemas, so after changing a schema run `data_validate` to see what no longer fits. Edits convert values to the column type when a schema exists and return the validation problems for what they touched.
The sidebar card copies the connect command for Claude Code and a config snippet for Claude Desktop, and shows recent tool
calls. Files edited through MCP appear live in the app.

Without the desktop app you can run the same tools over stdio against any folder:

```bash
pnpm --filter @sheet-tools/mcp stdio -- --workspace /path/to/folder [--allow-writes] [--yes]
```

There is no human in a stdio session to click Allow, so confirmations are refused unless you pass `--yes` to approve them up front.

## Roadmap

Generators (Excel/JSON to schema, schema to TypeScript), packaging with signing, and auto-update.

## Schema ⇄ data, in both directions

- **Schema → data:** "New data file from schema" (Ctrl/Cmd+Shift+N, the button in the schema editor, or right-click a schema in the Explorer) creates an untitled data file with the schema's sheets and blocks, empty, with headers in place. MCP: `data_create_workbook` with `schema_file`.
- **Data → schema:** "New schema from data file" (command palette, right-click a data file in the Explorer, or the **Generate schema from this data** button shown when a data file has no schema) infers sheets, blocks, column types and nullability from the data and opens it as an untitled schema to review and save. MCP: `schema_create` with `from_data_file`.
- A data file finds its schema by workbook name, so a generated schema validates the data it came from straight away.

## Entering data first

The data grid works like a spreadsheet: empty rows and columns continue past your data. Type into an empty row to add it (rows above it are added too), type a name in an empty column header, or type into an empty column cell, to add a column (double-click any header to rename it). Nothing past the data is saved. Once a table looks right, use **Generate schema from this data** to get its schema.

Click a column header to select the whole column and change its type from the dropdown that appears in the header. Values that convert cleanly are converted (text to numbers, `"true"` to booleans, JSON text to objects or arrays); any that cannot stay as they are and are flagged. If the data has a schema, its column is changed too (unsaved until you save the schema); without one the header shows the type inferred from the values.

Selection works like Excel: click a column header or a row number to select the whole column or row, Shift+click (or drag across headers or row numbers) to extend it, drag across cells or Shift+arrows for a range, Ctrl/Cmd+A for everything. Copy, cut, Delete and the right-click menu act on the whole selection.

The corner cell above the row numbers selects the whole block. Press a row number and drag to move that row (or all selected rows), or press a column header and drag to move that column; a line shows where it will land, and a plain click just selects. The ⠿ grip beside the number or in the header does the same. Shift+click extends a selection. Move up/down and Move column left/right are in the right-click menus too. The column menu has Sort A → Z and Sort Z → A (the rows are reordered in the data, empty values last, numbers sorted as numbers) and Move column left/right. Empty rows below the data behave like any other row: right-click, drag or insert on one and it becomes a real row (untouched empty rows are never saved).

Right-click a row number, a column header or a cell for insert, duplicate, clear and delete (columns also rename and change type). There are no Add row / Delete row buttons; Ctrl/Cmd+Enter and Ctrl/Cmd+Shift+Backspace still work.

A list opens pre-filled with its schema's keys, ready for values. When you add a column to a table or a key to a list in the data, the linked schema gets it too (unsaved until you save the schema); renaming a column or key renames it in the schema.

## End-to-end checks

`pnpm e2e:web` drives the web app in Chromium and `pnpm e2e:desktop` drives the real Electron window (use `xvfb-run -a` on a machine without a display; set `CHROMIUM_PATH` to reuse an installed Chromium). Both run the same row and column drag-and-drop checks.

## Required fields

Every field is optional by default (the JSON Schema type is `["string", "null"]`, the same form sheet-json uses). Turn **Required** on for a field to make it `"string"` only, so empty values are flagged. New fields, schemas inferred from data, and columns or keys added in the data are all optional; the MCP schema tools take `required: true` instead of the old `nullable`.

## Code structure

The UI package follows [Bulletproof React](https://github.com/alan2207/bulletproof-react): code is grouped by feature, and imports only flow one way, **shared → features → app**.

```
packages/ui/src
  app/              the shell: workbench, command palette, shortcuts, command list (may import features)
  features/
    schema-editor/  components/, actions.ts, index.ts
    data-editor/    components/, hooks/, actions/, api/, utils/ (tests next to the code), index.ts
    problems/       components/, index.ts
    mcp/            components/, index.ts
  components/       shared UI: primitives, context menu, inline rename, resizable panels, prompt dialog
  stores/           workspace store (open documents, history, selection)
  lib/              platform interface, utils, workbook helpers
```

- Absolute imports: `#components/*`, `#lib/*`, `#stores/*`, `#features/<name>` (the feature's `index.ts`, its public API). Inside a feature, use relative imports.
- `pnpm lint` enforces the boundaries: shared code cannot import features or the app, features cannot import each other or the app, and the app reaches a feature only through its index.
- `packages/mcp/src/tools/` holds the MCP tools by group (workbook, sheet, table, list, query, schema, import/export), each a `register…Tools(ctx)` function over shared helpers in `context.ts`; `server.ts` only wires them together.
- `apps/web` and `apps/desktop` stay thin shells around `@sheet-tools/ui`; `@sheet-tools/core` and `@sheet-tools/mcp` have no UI dependencies.
