import { isDeepStrictEqual } from "node:util";
import path from "path";
import { JsonSchema } from "../beans/JsonSchema";
import { FileUtil } from "./FileUtil";
import { GeneratorUtil } from "./GeneratorUtil";
import { ListGeneratorUtil } from "./ListGeneratorUtil";
import { SchemaRefResolverUtil } from "./SchemaRefResolverUtil";
import { TableGeneratorUtil } from "./TableGeneratorUtil";

export type GeneratedDefinition = { schema: JsonSchema; isCommon?: boolean };

export class SheetGeneratorUtil {
	/**
	 * Writes the zod bean of a sheet and of each of its blocks, and the util class that has an add
	 * method and a get method for each block.
	 * @param rootSchema - The JSON Schema of the workbook
	 * @param sheet - The JSON Schema of the sheet, or a reference to it
	 * @param sheetsDir - The directory for all generated sheets
	 * @param tablesDir - The directory for all generated tables
	 * @param listsDir - The directory for all generated lists
	 * @param definitions - Block definitions already written for this directory, by generated class name.
	 */
	public static generate(rootSchema: JsonSchema, sheet: JsonSchema, sheetsDir: string, tablesDir: string, listsDir: string, definitions = new Map<string, GeneratedDefinition>()) {
		const sheetSchema = SchemaRefResolverUtil.resolveIfRef(sheet, rootSchema)!;

		const blocksSchema = SchemaRefResolverUtil.resolveIfRef(sheetSchema.properties?.blocks, rootSchema);
		if (!blocksSchema || blocksSchema.type !== "array") {
			throw new Error(`Invalid JSON Schema: "blocks" definition not found or malformed.`);
		}

		const blockItems = SchemaRefResolverUtil.resolveIfRef(blocksSchema.items, rootSchema);
		if (!blockItems) {
			throw new Error(`Invalid JSON Schema: "blocks.items" not found.`);
		}

		const blockOneOf = blockItems.oneOf;
		if (!Array.isArray(blockOneOf)) {
			throw new Error(`Invalid JSON Schema: "blocks.items.oneOf" not found or not an array.`);
		}

		const sheetName = GeneratorUtil.getFirstEnum(sheetSchema, "name");
		const workbookName = GeneratorUtil.getFirstEnum(rootSchema, "name");
		const sheetSource = definitions.has(GeneratorUtil.className(sheetName, "Sheet")) ? `${workbookName}_${sheetName}` : sheetName;
		const sheetClassName = GeneratorUtil.className(sheetSource, "Sheet");
		if (definitions.has(sheetClassName)) throw new Error(`Duplicate generated sheet "${sheetClassName}".`);
		definitions.set(sheetClassName, { schema: sheetSchema });

		const blocks = blockOneOf.map((block: JsonSchema) => {
			const blockSchema = SchemaRefResolverUtil.resolveIfRef(block, rootSchema)!;
			const name = GeneratorUtil.getFirstEnum(blockSchema, "name");
			const isList = GeneratorUtil.getFirstEnum(blockSchema, "@entity") === "list";
			const suffix = isList ? "List" : "Table";
			let sourceName = name;
			let className = GeneratorUtil.className(name, suffix);
			// Keep the JSON name and accessors stable. Only disambiguate generated files and types.
			if (definitions.has(className) && !isDeepStrictEqual(definitions.get(className)?.schema, blockSchema)) {
				sourceName = `${sheetSource}_${name}`;
				className = GeneratorUtil.className(sourceName, suffix);
				if (definitions.has(className)) {
					throw new Error(`Duplicate generated block class "${className}" in sheet "${sheetName}".`);
				}
			}
			// A reference and an inline definition can point to the same generated block.
			const existing = definitions.get(className);
			const isCommon = existing?.isCommon ?? Boolean(block.$ref);
			if (!existing) {
				definitions.set(className, { schema: blockSchema, isCommon });
				if (isList) {
					ListGeneratorUtil.generate(blockSchema, name, listsDir, isCommon, sourceName);
				} else {
					TableGeneratorUtil.generate(blockSchema, name, tablesDir, isCommon, sourceName);
				}
			}

			const importDir = `${isList ? "lists" : "tables"}${isCommon ? "/common" : ""}`;
			const entity = isList ? "list" : "table";
			const methodName = GeneratorUtil.capitalize(GeneratorUtil.toCamelCase(name));
			return { name, className, entity, methodName, importPath: `../../${importDir}/${GeneratorUtil.toKebabCase(sourceName)}/${className}` };
		});

		const imports = blocks.map((block) => `import { ${block.className}, ${block.className}Util } from "${block.importPath}";`).join("\n");

		const accessors = blocks
			.map(
				(block) => `
	static add${block.methodName}(sheet: ${sheetClassName}, ${block.entity}: ${block.className}): void {
		SheetUtil.addBlock(sheet, ${block.entity});
	}

	/** Gets the block, or null if the sheet does not have it. */
	static get${block.methodName}(sheet: ${sheetClassName}): ${block.className} | null {
		return SheetUtil.getBlock(sheet, ${GeneratorUtil.literal(block.name)}) as ${block.className} | null;
	}`,
			)
			.join("\n");

		const blockSchemas = GeneratorUtil.oneOf(
			`z.discriminatedUnion("name", `,
			blocks.map((block) => block.className),
		);

		const content = `${GeneratorUtil.AUTO_GEN_COMMENT}import { Sheet${blocks.length ? ", SheetUtil" : ""} } from "@in-org-quicko/sheet-core";
import { z } from "zod";
${imports}

export const ${sheetClassName} = Sheet.extend({
	name: z.literal(${GeneratorUtil.literal(sheetName)}),
	blocks: z.array(${blockSchemas}),
});

export type ${sheetClassName} = z.infer<typeof ${sheetClassName}>;

export class ${sheetClassName}Util {
	/** Creates the sheet with each of its blocks, and no rows or items. */
	static create(): ${sheetClassName} {
		return {
			"@entity": "sheet",
			name: ${GeneratorUtil.literal(sheetName)},
			blocks: [${blocks.map((block) => `${block.className}Util.create()`).join(", ")}],
		};
	}
${accessors}
}
`;

		FileUtil.write(path.join(sheetsDir, GeneratorUtil.toKebabCase(sheetSource), `${sheetClassName}.ts`), content);
		return { name: sheetName, sourceName: sheetSource, className: sheetClassName, methodName: GeneratorUtil.capitalize(GeneratorUtil.toCamelCase(sheetName)) };
	}
}
