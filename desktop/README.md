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
bearer token, and rejects browser origins. Tools that change files are blocked until you turn on **Allow writes**, and
overwriting an existing file asks for confirmation in the app.

Tools: `list_workbooks`, `get_schema`, `read_block`, `validate_data` (read-only) and `create_schema_from_data`,
`create_data_from_schema`, `update_cells`, `add_rows` (need writes). The sidebar card copies the connect command for Claude Code
and a config snippet for Claude Desktop, and shows recent tool calls. Files edited through MCP appear live in the app.

Without the desktop app you can run the same tools over stdio against any folder:

```bash
pnpm --filter @sheet-tools/mcp stdio -- --workspace /path/to/folder [--allow-writes]
```

## Roadmap

Generators (Excel/JSON to schema, schema to TypeScript), packaging with signing, and auto-update.
