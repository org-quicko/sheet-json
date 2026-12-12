import { resolve } from "node:path"
import { defineConfig } from "electron-vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

export default defineConfig({
  // Bundle workspace packages (TypeScript sources) and the MCP SDK into the main process.
  main: { build: { externalizeDeps: false, rollupOptions: { input: { index: resolve("src/main/index.ts") } } } },
  preload: { build: { rollupOptions: { input: { index: resolve("src/preload/index.ts") } } } },
  renderer: {
    root: resolve("src/renderer"),
    build: { rollupOptions: { input: { index: resolve("src/renderer/index.html") } } },
    plugins: [react(), tailwindcss()],
  },
})
