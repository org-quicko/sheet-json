import * as path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
	resolve: {
		// The generated code imports @org-quicko/sheet. The tests run it against the library source
		// in this repository, with the dependencies that this package installs.
		alias: {
			"@org-quicko/sheet": path.resolve(import.meta.dirname, "../org-quicko-sheet-core/index.ts"),
		},
		dedupe: ["zod", "xlsx", "@org-quicko/core"],
	},
	test: {
		environment: "node",
		include: ["tests/**/*.test.ts"],
		setupFiles: ["tests/setup.ts"],
		testTimeout: 60_000,
		coverage: {
			include: ["src/**/*.ts"],
			exclude: ["src/**/index.ts", "src/commands/**"],
		},
	},
});
