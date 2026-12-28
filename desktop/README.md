# Sheet Tools: desktop and web

A keyboard-first workbench for sheet-json. You work on the data, like in a spreadsheet; the schema is kept for you in the background and can be imported and exported.
One codebase, two shells:

```
packages/core     pure TypeScript: schema model, JSON Schema import/export, validation (no DOM, no Electron)
packages/mcp      MCP server (tools), localhost HTTP transport and a stdio CLI, plus the workspace file layer
packages/ui       React + Tailwind + shadcn-style components: workbench, data grid, field dialog, structure panel, command palette
apps/web          Vite SPA. Files live in browser storage (IndexedDB)
apps/desktop      Electron shell. Files live in the app's storage (IndexedDB), the same as on the web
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

Both apps keep the workspace files in IndexedDB. The first time the desktop app starts with this storage, it copies the `.json` files of the workspace folder that older versions used (`~/Documents/Sheet Tools`, the folder you chose, or `SHEET_TOOLS_WORKSPACE`) into IndexedDB. It does not change or delete that folder. If a file or the folder cannot be read, the app says so and tries again at the next start.

## Files

Data files are named `<name>.data.json` (a plain `.json` still opens as data). Use **Open file…** (Ctrl/Cmd+O) to copy one from disk into the workspace and open it. **Import…** (File menu, or the import buttons in the Explorer and the empty views) reads a schema or workbook from a file, from pasted text, or from an http(s) address, and copies it into the workspace. A schema that you import to check a workbook is not copied. Pasted text without a file name takes the name in its JSON. On the web, an address can be imported only if its server lets browsers read it (CORS); the desktop app downloads it in the main process, so that limit does not apply. **Export schema…** (File menu, or right-click a schema in the Explorer) saves a copy of a schema to disk, with any unsaved changes. **Save** / **Save as…** (Ctrl/Cmd+Shift+S) write to the workspace, not back to the file on disk; use **Export** to save a copy to disk. New files stay untitled until saved. Side panels resize by dragging their edge (double-click to reset).

**Each data file owns its schema.** It is saved next to the data as `<name>.schema.json` (report.data.json and report.schema.json), in the same JSON Schema shape the existing Sheet Tools site produces, so it is a normal file other tools can read. The Explorer shows one entry for the pair. Why a sidecar file: the data format stays exactly sheet-json (nothing embedded in it), the schema is a standalone artifact you can version, diff and hand to other tools, and the MCP tools find it by name with no lookup. Rename, duplicate and delete move the pair together. If the schema cannot be saved, the data is still saved and the schema stays an explicit **Export schema…**.

### Open a file from a link (web)

The web app opens files from its address:

| Parameter | Opens |
| --- | --- |
| `schema_url` | A sheet-json schema, in the Schema view |
| `data_url` | A sheet-json workbook, in the Data view |

```
https://<web app>/?data_url=https%3A%2F%2Fexample.com%2Freport.data.json
```

The value is a full http(s) address. Encode it (`encodeURIComponent`), or an `&` or `#` in it cuts it off. Its server must let browsers read the file (CORS). A file that is opened alone is copied into the workspace, as with **Import…**. If a different file with that name is there, the app asks before it overwrites it; Cancel opens the copy you have.

With both parameters, only the workbook is copied into the workspace. The schema checks that workbook, as below, and does not go into the Schemas list. If the schema cannot be opened, the app says why and shows the workbook unchecked. If the workbook cannot be opened, the app says why and does not use the schema.

## Check a workbook against a schema

The check uses a schema that you import for it. It does not use the schemas of the Schemas list. With a workbook on screen, use **Apply schema…** (beside **Import workbook…** at the top of the Workbooks list, in the File menu or in the command palette) and give the schema as a file, as pasted text or as a URL. **Import…** and **Open file…** (`Cmd/Ctrl+O`) do the same with a schema while **Workbooks** is selected in the left bar. While **Schemas** is selected, they import the schema into the Schemas list.

The names do not have to agree. Cells that break the schema are marked, with the reason when you point at a cell, and the Problems panel lists them all (`F8` goes to the next one). The workbook does not change. The schema is not saved and does not go into the Schemas list. Apply another schema to replace the first one, and use **Remove schema** to end the check; no file is deleted. **Apply schema…** is not available until a workbook is open. The check lasts until you close the workbook or reload.

## Keyboard

Press `?` in the app for the full list. Highlights: `Cmd/Ctrl+K` command palette, `Cmd/Ctrl+P` go to file or block,
`F8` next problem, `Cmd/Ctrl+Enter` insert row, `Cmd/Ctrl+S` save, `Cmd/Ctrl+Z` undo.

## Security model (desktop)

The renderer is sandboxed (`contextIsolation`, no Node integration, strict CSP). It reaches the disk only through a small
typed IPC surface: native dialogs to open a copy of a file and to export a copy. The workspace files stay in the renderer's IndexedDB.

## MCP server

The desktop app runs a local MCP server over the workspace files for as long as it is open; there is nothing to switch on. It listens on `127.0.0.1:7421` only, requires a bearer token (kept in the app's settings, never shown; the **Claude Code**, **Codex** and **Claude Desktop** buttons in the sidebar card copy a ready-made connect command or config that includes it), and rejects browser origins.

The workspace files are in IndexedDB in the app window, so the server reads and writes them through the window. The window must be open for the workspace tools to work.

**Safety model.** The server reaches the workspace files, plus any `.json` file you open from disk with `file_open`. The app asks you (a native dialog) before the steps that cannot be undone: overwriting a file, any `remove_*` or `delete_*`, and the first access to a path outside the workspace (the dialog names the exact path; once approved, that file is edited in place until the app restarts). Declining changes nothing.

**Tools** (34), in three groups named by prefix. Rows, items and indexes are zero-based. Schemas and workbooks are separate files with no link between them; a tool only uses a schema when you name it.

| Group | What it does | Tools |
| --- | --- | --- |
| `file_*` (4) | Files | `file_list` (kind told from content), `file_open` (a schema or workbook from anywhere on disk, in place, nothing copied), `file_save_as`, `file_delete` (workspace only) |
| `schema_*` (15) | Edit schema structure | `schema_get` (outline or JSON Schema), `schema_create` (empty), `schema_update_workbook`, `schema_add_sheet` / `_update_sheet` / `_remove_sheet`, `schema_add_table` / `_update_table` / `_remove_table`, `schema_add_list` / `_update_list` / `_remove_list`, `schema_add_fields` / `_update_field` / `_remove_fields` (columns of a table, keys of a list, with type, `required` and rules) |
| `workbook_*` (15) | Read and edit workbook rows | `workbook_get`, `workbook_create` (empty, from a schema: the only way to make one), `workbook_add_rows` / `_update_rows` / `_remove_rows` / `_move_rows`, `workbook_add_items` / `_update_items` / `_remove_items` / `_move_items`, `workbook_read_block`, `workbook_find`, `workbook_validate` (needs `schema_file`), `workbook_import_csv` (rows into an existing table), `workbook_export_csv` |

A workbook's structure is fixed by the schema it was made from: there are no tools to add, rename or remove its sheets, tables, lists or columns, only to edit, remove and reorder rows and items. Schema tools never change workbooks. Row tools accept an optional `schema_file` to convert values to the column types and to return the problems for the rows they touched.
The sidebar card copies the connect command for Claude Code, an entry for `~/.codex/config.toml` for Codex (replace an earlier `[mcp_servers.sheet-tools]` entry, do not add a second one) and a config snippet for Claude Desktop, and shows recent tool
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
- MCP: `workbook_create` with `schema_file` starts an empty workbook from a schema.

## Entering data first

The data grid works like a spreadsheet: empty rows and columns continue past your data. Type into an empty row to add it (rows above it are added too), type a name in an empty column header, or type into an empty column cell, to add a column (double-click an existing header for the field dialog). Nothing past the data is saved. The schema is inferred from what you type (column types from the values) and refined in the field dialog.

Click a column header to select the whole column and change its type from the dropdown that appears in the header. Values that convert cleanly are converted (text to numbers, `"true"` to booleans, JSON text to objects or arrays); any that cannot stay as they are and are flagged. The schema column changes with it, in the same undo step.

Selection works like Excel: click a column header or a row number to select the whole column or row, Shift+click (or drag across headers or row numbers) to extend it, drag across cells or Shift+arrows for a range, Ctrl/Cmd+A for everything. Copy, cut, Delete and the right-click menu act on the whole selection.

The corner cell above the row numbers selects the whole block. Press a row number and drag to move that row (or all selected rows), or press a column header and drag to move that column; a line shows where it will land, and a plain click just selects. The ⠿ grip beside the number or in the header does the same. Shift+click extends a selection. Move up/down and Move column left/right are in the right-click menus too. The column menu has Sort A → Z and Sort Z → A (the rows are reordered in the data, empty values last, numbers sorted as numbers) and Move column left/right. Empty rows below the data behave like any other row: right-click, drag or insert on one and it becomes a real row (untouched empty rows are never saved).

Right-click a row number, a column header or a cell for insert, duplicate, clear and delete (columns also rename and change type). There are no Add row / Delete row buttons; Ctrl/Cmd+Enter and Ctrl/Cmd+Shift+Backspace still work.

A list opens pre-filled with its schema's keys, ready for values.

## End-to-end checks

`pnpm e2e:web` drives the web app in Chromium and `pnpm e2e:desktop` drives the real Electron window (use `xvfb-run -a` on a machine without a display; set `CHROMIUM_PATH` to reuse an installed Chromium). Both run the same row and column drag-and-drop checks.

`pnpm e2e:links` checks the `schema_url` and `data_url` parameters of the web app.

`pnpm e2e:welcome` checks that the demo on the Welcome screen moves, and that it does not move behind a dialog.

`pnpm e2e:modeler` drives the Schemas and Data workbench in the real Electron window: make a schema from a workbook, edit the schema and the workbook independently, make an empty workbook from a schema, save.

## Schemas and Data (experiment)

The Explorer has two sections, **Schemas** and **Data**, and the two are not linked. A schema opens in the Schema view (one row per field, edited in place); a workbook opens in the Data view (the grid, with its own header and column types). Editing one never changes the other. Two one-time copies cross between them: right-click a schema for *New empty workbook from this schema*, and right-click a workbook (or use the sparkle button) for *New schema from this workbook*. Nothing is written next to a workbook. The earlier file editor is still in the code behind `localStorage["sheet-tools:legacy-editor"] = "on"`.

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
