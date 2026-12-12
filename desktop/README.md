# Sheet Tools: desktop and web

A keyboard-first workbench for sheet-json. You work on the data, like in a spreadsheet; the schema is kept for you in the background and can be imported and exported.
One codebase, two shells:

```
packages/core     pure TypeScript: schema model, JSON Schema import/export, validation (no DOM, no Electron)
packages/mcp      MCP server (tools), localhost HTTP transport and a stdio CLI, plus the workspace file layer
packages/ui       React + Tailwind + shadcn-style components: workbench, data grid, field dialog, structure panel, command palette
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

Data files are named `<name>.data.json` (a plain `.json` still opens as data). Use **Open file…** (Ctrl/Cmd+O) to open one from disk and **Save** / **Save as…** (Ctrl/Cmd+Shift+S) to write it back; new files stay untitled until saved. Side panels resize by dragging their edge (double-click to reset).

**Each data file owns its schema.** It is saved next to the data as `<name>.schema.json` (report.data.json and report.schema.json), in the same JSON Schema shape the existing Sheet Tools site produces, so it is a normal file other tools can read. The Explorer shows one entry for the pair. Why a sidecar file: the data format stays exactly sheet-json (nothing embedded in it), the schema is a standalone artifact you can version, diff and hand to other tools, and the MCP tools find it by name with no lookup. Rename, duplicate and delete move the pair together. Where a host cannot write beside a file (a file opened in a browser without folder access) the data is saved and the schema stays an explicit **Export schema…**.

## Keyboard

Press `?` in the app for the full list. Highlights: `Cmd/Ctrl+K` command palette, `Cmd/Ctrl+P` go to file or block,
`F8` next problem, `Cmd/Ctrl+Enter` insert row, `Cmd/Ctrl+S` save, `Cmd/Ctrl+Z` undo.

## Security model (desktop)

The renderer is sandboxed (`contextIsolation`, no Node integration, strict CSP). It reaches the disk only through a small
typed IPC surface that accepts bare `*.json` file names inside the workspace folder; paths are validated in the main process.

## MCP server

The desktop app runs a local MCP server over the workspace folder for as long as it is open; there is nothing to switch on. It listens on `127.0.0.1:7421` only, requires a bearer token (kept in the app's settings, never shown; the **Claude Code** and **Claude Desktop** buttons in the sidebar card copy a ready-made connect command or config that includes it), and rejects browser origins.

**Safety model.** The server only reaches the workspace folder, and the app asks you (a native dialog) before the steps that cannot be undone: overwriting a file, any `remove_*` or `delete_*`, removing table columns, and every import or export that touches a path outside the workspace (the dialog names the exact path). Declining changes nothing.

**Tools** (42), in three groups named by prefix. Rows, items and indexes are zero-based.

| Group | What it does | Tools |
| --- | --- | --- |
| `file_*` (4) | Workspace files | `file_list`, `file_delete`, `file_import`, `file_export` (JSON, either kind, from or to any path) |
| `schema_*` (15) | Edit schema definitions (a data file's own schema is `<name>.schema.json` next to it) | `schema_get` (outline or JSON Schema), `schema_create` (empty or inferred from data), `schema_update_workbook`, `schema_add_sheet` / `_update_sheet` / `_remove_sheet`, `schema_add_table` / `_update_table` / `_remove_table`, `schema_add_list` / `_update_list` / `_remove_list`, `schema_add_fields` / `_update_field` / `_remove_fields` (columns of a table, keys of a list, with type and rules) |
| `data_*` (23) | Edit and read data | `data_get_workbook`, `data_create_workbook` (empty or from a schema), `data_update_workbook`, `data_add_sheet` / `_update_sheet` / `_remove_sheet`, `data_add_table` / `_update_table` / `_remove_table`, `data_add_rows` / `_update_rows` / `_remove_rows`, `data_add_list` / `_update_list` / `_remove_list`, `data_add_items` / `_update_items` / `_remove_items`, `data_read_block`, `data_find`, `data_validate`, `data_import_csv`, `data_export_csv` |

Data tools keep the data file's own schema in step (new sheets, tables, columns and keys are added to it, removed ones dropped; rules are kept). Schema tools never change data files, so after changing a schema run `data_validate` to see what no longer fits. Edits convert values to the column type when a schema exists and return the validation problems for what they touched.
The sidebar card copies the connect command for Claude Code and a config snippet for Claude Desktop, and shows recent tool
calls. Files edited through MCP appear live in the app.

Without the desktop app you can run the same tools over stdio against any folder:

```bash
pnpm --filter @sheet-tools/mcp stdio -- --workspace /path/to/folder [--yes]
```

There is no human in a stdio session to click Allow, so confirmations are refused unless you pass `--yes` to approve them up front.

## Roadmap

Generators (Excel/JSON to schema, schema to TypeScript), packaging with signing, and auto-update.

## The data view is the only editor

There is no separate schema view. Edit the data and the schema follows: a new sheet, table, list, column or key appears in the schema, a removed one leaves it, and renames keep their rules. Undo and redo move data and schema together.

- **Define a field:** double-click a column header (or a list key), or press F2 on a selected column, to open the field dialog: name, type, required, number format, description, pattern, min/max length, minimum/maximum, allowed values and examples. Save applies it all as one undo step. Table columns are optional unless you switch **Required** on; list values can always be null.
- **Add blocks:** the **+** next to the block name, the block switcher, the sheet tab menu and the empty-sheet buttons add a table or list (you name it). A table starts with one column, a list with no keys. The block switcher also renames and deletes the current block. Add sheets with the **+** in the sheet bar.
- **See the schema:** the structure panel (Ctrl/Cmd+Alt+B) shows a read-only outline and the schema JSON.
- **Import a schema:** *New data file from schema…* (File menu, command palette) opens a schema you pick as a new, empty data file with that structure. A schema file in the Explorer that no data file owns appears as a workbook and opens the same way. Importing never changes an existing file.
- **Export a schema:** *Export schema…* (command palette, the Explorer right-click menu, or the **Export** button in the structure panel) saves the schema as sheet-json JSON Schema (draft-07) wherever you choose. It is the same shape the sheet-json generators produce, and reading accepts their `definitions`/`$ref` form too.
- MCP: `data_create_workbook` with `schema_file` starts a data file from a schema, and `schema_create` with `from_data_file` writes its schema.

## Entering data first

The data grid works like a spreadsheet: empty rows and columns continue past your data. Type into an empty row to add it (rows above it are added too), type a name in an empty column header, or type into an empty column cell, to add a column (double-click an existing header for the field dialog). Nothing past the data is saved. The schema is inferred from what you type (column types from the values) and refined in the field dialog.

Click a column header to select the whole column and change its type from the dropdown that appears in the header. Values that convert cleanly are converted (text to numbers, `"true"` to booleans, JSON text to objects or arrays); any that cannot stay as they are and are flagged. The schema column changes with it, in the same undo step.

Selection works like Excel: click a column header or a row number to select the whole column or row, Shift+click (or drag across headers or row numbers) to extend it, drag across cells or Shift+arrows for a range, Ctrl/Cmd+A for everything. Copy, cut, Delete and the right-click menu act on the whole selection.

The corner cell above the row numbers selects the whole block. Press a row number and drag to move that row (or all selected rows), or press a column header and drag to move that column; a line shows where it will land, and a plain click just selects. The ⠿ grip beside the number or in the header does the same. Shift+click extends a selection. Move up/down and Move column left/right are in the right-click menus too. The column menu has Sort A → Z and Sort Z → A (the rows are reordered in the data, empty values last, numbers sorted as numbers) and Move column left/right. Empty rows below the data behave like any other row: right-click, drag or insert on one and it becomes a real row (untouched empty rows are never saved).

Right-click a row number, a column header or a cell for insert, duplicate, clear and delete (columns also rename and change type). There are no Add row / Delete row buttons; Ctrl/Cmd+Enter and Ctrl/Cmd+Shift+Backspace still work.

A list opens pre-filled with its schema's keys, ready for values.

## End-to-end checks

`pnpm e2e:web` drives the web app in Chromium and `pnpm e2e:desktop` drives the real Electron window (use `xvfb-run -a` on a machine without a display; set `CHROMIUM_PATH` to reuse an installed Chromium). Both run the same row and column drag-and-drop checks.

`pnpm e2e:modeler` drives the data modeler in the real Electron window: generate a model from data, rename a field with the migration preview, add a field from the grid, save the model and its bound data files.

## Data modeler (experiment)

The **Modeler** toggle in the title bar switches from the file editor to a data-modeler view. The model (a `*.schema.json`) is the source of truth and any number of `*.data.json` files whose workbook has the same name are bound to it. The left tree is model → sheets → blocks, then a **Data** node listing the bound files. Each block has a **Structure** tab (an inline-editable table of fields) and a **Data** tab (the grid for the chosen data file). Grid headers cannot change the model silently: a new header offers *Add field to model*. Renames, type changes and deletions are applied to the model and every bound file together, after a preview when values would be touched.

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
