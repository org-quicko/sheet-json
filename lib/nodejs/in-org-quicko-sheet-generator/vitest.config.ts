import * as path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
	resolve: {
		// The generated code imports @in-org-quicko/sheet-core. The tests run it against the library source
		// in this repository, with the dependencies that this package installs.
		alias: {
			"@in-org-quicko/sheet-core": path.resolve(import.meta.dirname, "../in-org-quicko-sheet-core/index.ts"),
		},
		dedupe: ["zod", "xlsx", "@in-org-quicko/core"],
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
