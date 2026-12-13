// Bundles the stdio server into one self-contained file for the sheet-builder Claude Code plugin,
// so the plugin runs with plain `node` and needs no pnpm install. Run: pnpm build:plugin-mcp
import { build } from "esbuild"
import { fileURLToPath } from "node:url"

const out = fileURLToPath(new URL("../../../../resources/plugins/sheet-builder/server/sheet-tools-mcp.mjs", import.meta.url))

await build({
  entryPoints: [fileURLToPath(new URL("../src/stdio.ts", import.meta.url))],
  outfile: out,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  legalComments: "none",
  // Some CommonJS dependencies call require(); give the ESM bundle one.
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
})
console.log(`wrote ${out}`)
