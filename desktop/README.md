# Sheet Tools: desktop and web

A keyboard-first workbench for sheet-json: design workbook schemas, then open, validate and edit data against them.
One codebase, two shells:

```
packages/core     pure TypeScript: schema model, JSON Schema import/export, validation (no DOM, no Electron)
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

## Roadmap

MCP server (stdio and localhost HTTP), generators (Excel/JSON to schema, schema to TypeScript), packaging with signing,
and auto-update. See the proposal for details.
