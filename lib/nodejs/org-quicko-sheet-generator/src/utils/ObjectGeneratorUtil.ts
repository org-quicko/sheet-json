import { tmpdir } from "node:os";
import fs from "fs";
import path from "path";
import { JsonSchema } from "../beans/JsonSchema";
import { FileUtil } from "./FileUtil";
import { GeneratorUtil } from "./GeneratorUtil";
import { type GeneratedDefinition, SheetGeneratorUtil } from "./SheetGeneratorUtil";
import { WorkbookGeneratorUtil } from "./WorkbookGeneratorUtil";

// --- Core Code-Generation Logic -----------------------------

/**
 * Given a JSON Schema that describes a "Workbook" object,
 * parse it to find all the Sheets and Blocks definitions.
 * Then generate a zod bean and a util class for each of them.
 */
export class ObjectGeneratorUtil {
	/**
	 * Generate zod beans and util classes from a JSON Schema.
	 * @param schema - The JSON Schema to generate classes from.
	 * @param outputDir - The directory to output the generated files to.
	 */
	public static generate(schema: JsonSchema, outputDir: string): void {
		this.stage(outputDir, (dir) => this.writeWorkbook(schema, dir, new Map()));
	}

	/** Keep input subdirectories separate and publish only a complete tree. */
	public static generateDirectory(inputDir: string, outputDir: string): void {
		const visit = (input: string, output: string) => {
			const definitions = new Map<string, GeneratedDefinition>();
			const entries = fs.readdirSync(input, { withFileTypes: true });
			for (const entry of entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
				const file = path.join(input, entry.name);
				if (entry.isDirectory()) {
					visit(file, path.join(output, entry.name));
				} else if (entry.isFile() && entry.name.endsWith(".json")) {
					try {
						this.writeWorkbook(JSON.parse(fs.readFileSync(file, "utf8")), output, definitions);
					} catch (error) {
						throw new Error(`${file}: ${error instanceof Error ? error.message : error}`, { cause: error });
					}
				}
			}
		};
		this.stage(outputDir, (dir) => visit(inputDir, dir));
	}

	private static stage(outputDir: string, write: (dir: string) => void): void {
		const staging = fs.mkdtempSync(path.join(tmpdir(), "sheet-generator-"));
		try {
			write(staging);
			fs.cpSync(staging, outputDir, { recursive: true });
		} finally {
			fs.rmSync(staging, { recursive: true, force: true });
		}
	}

	private static writeWorkbook(schema: JsonSchema, outputDir: string, definitions: Map<string, GeneratedDefinition>): void {
		const baseDir = outputDir;
		const workbookDir = path.join(baseDir, "workbook");
		const sheetsDir = path.join(baseDir, "sheets");
		const tablesDir = path.join(baseDir, "tables");
		const listsDir = path.join(baseDir, "lists");

		// Create all directories
		[baseDir, workbookDir, sheetsDir, tablesDir, listsDir].forEach((dir) => FileUtil.mkdir(dir));

		// Read the "sheets" schema definition
		const sheetsSchema = schema.properties?.sheets;
		if (!sheetsSchema || sheetsSchema.type !== "array" || !sheetsSchema.items) {
			throw new Error(`Invalid JSON Schema: "sheets" definition not found or malformed.`);
		}

		// Handle multiple sheet types if items is oneOf
		const sheetSchemas = sheetsSchema.items.oneOf || [sheetsSchema.items];

		const workbook = GeneratorUtil.className(GeneratorUtil.getFirstEnum(schema, "name"), "Workbook");
		if (definitions.has(workbook)) throw new Error(`Duplicate workbook "${workbook}".`);
		definitions.set(workbook, { schema });
		const sheets = sheetSchemas.map((sheet: JsonSchema) =>
			SheetGeneratorUtil.generate(schema, sheet, sheetsDir, tablesDir, listsDir, definitions),
		);
		WorkbookGeneratorUtil.generate(schema, sheets, workbookDir);

		// Generate index file
		this.generateIndexFile(baseDir, [
			{ folderPath: workbookDir, importPath: "./workbook" },
			{ folderPath: sheetsDir, importPath: "./sheets" },
			{ folderPath: tablesDir, importPath: "./tables" },
			{ folderPath: listsDir, importPath: "./lists" },
		]);
	}

	/**
	 * Generate an index file in the base directory that re-exports all generated code
	 * from the subdirectories (workbook, sheets, tables, lists).
	 */
	private static generateIndexFile(baseDir: string, subfolders: { folderPath: string; importPath: string }[]): void {
		try {
			const exportsMap = new Map<string, string>();
			const indexContent = [GeneratorUtil.AUTO_GEN_COMMENT];

			for (const { folderPath, importPath } of subfolders) {
				// Validate subfolder entries
				if (typeof folderPath !== "string" || typeof importPath !== "string") {
					throw new TypeError("Invalid subfolder entry: folderPath and importPath must be strings");
				}

				// Resolve and validate folder path
				const resolvedFolderPath = path.resolve(folderPath);
				if (!fs.existsSync(resolvedFolderPath)) {
					// Skipping non-existent directory
					continue;
				}

				try {
					// Get all files with safety checks
					const files = FileUtil.getAllFiles(resolvedFolderPath).filter((file) => {
						const isValidExtension = file.endsWith(".ts");
						const isIndexFile = file.includes("index.ts");
						const isWithinAllowedPath = file.startsWith(resolvedFolderPath);

						if (!isWithinAllowedPath) {
							// Skipping file outside allowed directory
							return false;
						}

						return isValidExtension && !isIndexFile;
					});

					// Process files and collect exports
					for (const file of files) {
						const relativePath = path.relative(resolvedFolderPath, file);
						const normalizedPath = path.posix.normalize(relativePath).replace(/\\/g, "/").replace(/\.ts$/, "");

						const fullImport = `${importPath}/${normalizedPath}`;
						const exportStatement = `export * from '${fullImport}';`;

						// Deduplicate exports
						if (!exportsMap.has(fullImport)) {
							exportsMap.set(fullImport, exportStatement);
							indexContent.push(exportStatement);
						}
					}
				} catch (error) {
					throw new Error(`Failed to process directory ${resolvedFolderPath}: ${(error as Error).message}`);
				}
			}

			// Sort exports alphabetically for consistency
			indexContent.sort((a, b) => a.localeCompare(b));

			// Add newline at end of file
			indexContent.push("");

			// Write index file with improved FileUtil.write
			const indexPath = path.join(baseDir, "index.ts");
			FileUtil.write(indexPath, indexContent.join("\n"));
		} catch (error) {
			throw new Error(`Index generation failed: ${(error as Error).message}`);
		}
	}
}
