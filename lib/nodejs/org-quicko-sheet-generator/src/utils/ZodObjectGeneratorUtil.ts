import path from "path";
import { JsonSchema } from "../beans/JsonSchema";
import { FileUtil } from "./FileUtil";
import { GeneratorUtil } from "./GeneratorUtil";
import { ObjectGeneratorUtil } from "./ObjectGeneratorUtil";
import { SchemaRefResolverUtil } from "./SchemaRefResolverUtil";

type Block = { schema: JsonSchema; name: string; entity: "table" | "list"; className: string; isCommon: boolean };

const CORE_ZOD_TYPES = ["JSONArray", "JSONObject", "JSONValue"];

/**
 * Generates zod beans from a workbook JSON Schema, for `@org-quicko/sheet/zod`.
 *
 * It writes the same folders and names as `ObjectGeneratorUtil`. Each bean is a zod schema
 * and a type with the same name: `OrdersTable.parse(json)` returns an `OrdersTable`.
 * Next to each bean, a util such as `OrdersSheetUtil` has the typed methods of the generated
 * class, such as `getOrdersTable(sheet)`. Each util method returns a new object and does not
 * change the object it gets.
 * It writes no mixins, because zod beans do not use `class-transformer`.
 */
export class ZodObjectGeneratorUtil {
	/**
	 * Generates zod beans from a JSON Schema.
	 * @param schema - The JSON Schema of the workbook
	 * @param outputDir - The directory to write the generated files to
	 */
	public static generate(schema: JsonSchema, outputDir: string): void {
		const workbookDir = path.join(outputDir, "workbook");
		const sheetsDir = path.join(outputDir, "sheets");
		const tablesDir = path.join(outputDir, "tables");
		const listsDir = path.join(outputDir, "lists");

		const sheetsSchema = schema.properties?.sheets;
		if (!sheetsSchema || sheetsSchema.type !== "array" || !sheetsSchema.items) {
			throw new Error(`Invalid JSON Schema: "sheets" definition not found or malformed.`);
		}
		const sheetSchemas: JsonSchema[] = (sheetsSchema.items.oneOf || [sheetsSchema.items]).map((sheet: JsonSchema) => SchemaRefResolverUtil.resolveIfRef(sheet, schema)!);

		this.generateWorkbook(schema, sheetSchemas, workbookDir);
		sheetSchemas.forEach((sheetSchema) => {
			const blocks = this.getBlocks(schema, sheetSchema);
			this.generateSheet(sheetSchema, blocks, sheetsDir);
			blocks.forEach((block) => (block.entity === "table" ? this.generateTable(block, tablesDir) : this.generateList(block, listsDir)));
		});

		ObjectGeneratorUtil.generateIndexFile(outputDir, [
			{ folderPath: workbookDir, importPath: "./workbook" },
			{ folderPath: sheetsDir, importPath: "./sheets" },
			{ folderPath: tablesDir, importPath: "./tables" },
			{ folderPath: listsDir, importPath: "./lists" },
		]);
	}

	/**
	 * Converts the JSON Schema of one cell or item value to zod code.
	 * Uses its `type`, `null` in its `type`, and `enum` for a string.
	 * @param valueSchema - The JSON Schema of the value
	 * @returns The zod code, such as `z.string().nullable()`
	 */
	public static toZod(valueSchema: JsonSchema | undefined): string {
		const types = ([] as unknown[]).concat(valueSchema?.type ?? []).map(String);
		const nullable = types.includes("null");
		const zodTypes = types
			.filter((type) => type !== "null")
			.map((type) => {
				if (type === "string" && valueSchema?.enum?.length) {
					return `z.enum([${valueSchema.enum.map((value) => GeneratorUtil.quote(String(value))).join(", ")}])`;
				}
				const zodType: Record<string, string> = {
					string: "z.string()",
					number: "z.number()",
					integer: "z.number()",
					epoch: "z.number()",
					long: "z.number()",
					boolean: "z.boolean()",
					object: "JSONObject",
					array: "JSONArray",
				};
				return zodType[type] ?? "JSONValue";
			});

		if (zodTypes.length === 0) {
			return nullable ? "z.null()" : "JSONValue";
		}
		const zod = zodTypes.length === 1 ? zodTypes[0] : `z.union([${zodTypes.join(", ")}])`;
		return nullable ? `${zod}.nullable()` : zod;
	}

	private static getBlocks(rootSchema: JsonSchema, sheetSchema: JsonSchema): Block[] {
		const blocksSchema = SchemaRefResolverUtil.resolveIfRef(sheetSchema.properties?.blocks, rootSchema);
		if (!blocksSchema || blocksSchema.type !== "array") {
			throw new Error(`Invalid JSON Schema: "blocks" definition not found or malformed.`);
		}
		const blockOneOf = SchemaRefResolverUtil.resolveIfRef(blocksSchema.items, rootSchema)?.oneOf;
		if (!Array.isArray(blockOneOf)) {
			throw new Error(`Invalid JSON Schema: "blocks.items.oneOf" not found or not an array.`);
		}

		return blockOneOf.map((block: JsonSchema) => {
			const schema = SchemaRefResolverUtil.resolveIfRef(block, rootSchema)!;
			const name = GeneratorUtil.getFirstEnum(schema, "name");
			const entity = GeneratorUtil.getFirstEnum(schema, "@entity") === "list" ? "list" : "table";
			const className = this.className(name, entity === "list" ? "List" : "Table");
			return { schema, name, entity, className, isCommon: Boolean(block.$ref) };
		});
	}

	private static generateWorkbook(schema: JsonSchema, sheetSchemas: JsonSchema[], workbookDir: string): void {
		const name = GeneratorUtil.getFirstEnum(schema, "name");
		const className = this.className(name, "Workbook");
		const sheets = sheetSchemas.map((sheetSchema) => {
			const sheetName = GeneratorUtil.getFirstEnum(sheetSchema, "name");
			return { name: sheetName, className: this.className(sheetName, "Sheet"), importPath: `../sheets/${GeneratorUtil.toKebabCase(sheetName)}` };
		});
		const methods = sheets.map(
			(sheet) => `    get${this.methodName(sheet.name)}: (workbook: ${className}) => WorkbookUtils.getSheet<${sheet.className}>(workbook, ${GeneratorUtil.quote(sheet.name)}),

    add${this.methodName(sheet.name)}: (workbook: ${className}, sheet: ${sheet.className}) => WorkbookUtils.addSheet(workbook, sheet),`,
		);

		const content = `${GeneratorUtil.AUTO_GEN_COMMENT}import { Workbook, WorkbookUtils } from '@org-quicko/sheet/zod';
import { z } from 'zod';
${sheets.map((sheet) => `import { ${sheet.className} } from '${sheet.importPath}/${sheet.className}';`).join("\n")}

export const ${className} = Workbook.extend({
    name: z.literal(${GeneratorUtil.quote(name)}),
    sheets: z.array(z.discriminatedUnion('name', [${sheets.map((sheet) => sheet.className).join(", ")}])),
});

export type ${className} = z.infer<typeof ${className}>;
${this.util(className, methods)}`;
		FileUtil.write(path.join(workbookDir, `${className}.ts`), content);
	}

	private static generateSheet(sheetSchema: JsonSchema, blocks: Block[], sheetsDir: string): void {
		const name = GeneratorUtil.getFirstEnum(sheetSchema, "name");
		const className = this.className(name, "Sheet");
		const imports = blocks.map((block) => `import { ${block.className} } from '../../${this.blockDir(block)}/${block.className}';`);
		const methods = blocks.map(
			(block) => `    get${this.methodName(block.name)}: (sheet: ${className}) => SheetUtils.getBlock<${block.className}>(sheet, ${GeneratorUtil.quote(block.name)}),

    add${this.methodName(block.name)}: (sheet: ${className}, ${block.entity}: ${block.className}) => SheetUtils.addBlock(sheet, ${block.entity}),`,
		);

		const content = `${GeneratorUtil.AUTO_GEN_COMMENT}import { Sheet, SheetUtils } from '@org-quicko/sheet/zod';
import { z } from 'zod';
${[...new Set(imports)].join("\n")}

export const ${className} = Sheet.extend({
    name: z.literal(${GeneratorUtil.quote(name)}),
    blocks: z.array(z.discriminatedUnion('name', [${blocks.map((block) => block.className).join(", ")}])),
});

export type ${className} = z.infer<typeof ${className}>;
${this.util(className, methods)}`;
		FileUtil.write(path.join(sheetsDir, GeneratorUtil.toKebabCase(name), `${className}.ts`), content);
	}

	private static generateTable(block: Block, tablesDir: string): void {
		const rowClassName = block.className.replace(/Table$/, "Row");
		const headerItems = block.schema.properties?.header?.items;
		const header: string[] = Array.isArray(headerItems) ? headerItems.map((item: JsonSchema) => item.enum?.[0] ?? "") : [];
		const cellSchemas = block.schema.properties?.rows?.items?.items ?? [];
		const columns = header.map((column, index) => `    ${GeneratorUtil.quote(column)}: ${this.toZod(cellSchemas[index])},`);

		const row = `${GeneratorUtil.AUTO_GEN_COMMENT}${this.coreImport(columns.join("\n"))}import { defineRow } from '@org-quicko/sheet/zod';
import { z } from 'zod';

export const ${rowClassName} = defineRow({
${columns.join("\n")}
});
`;
		const methods = [
			`    getRow: (table: ${block.className}, index: number) => TableUtils.getRow(table, index),`,
			`    addRow: (table: ${block.className}, row: Row) => TableUtils.addRow(table, row),`,
			`    replaceRow: (table: ${block.className}, index: number, row: Row) => TableUtils.replaceRow(table, index, row),`,
		];
		const table = `${GeneratorUtil.AUTO_GEN_COMMENT}import { Row, Table, TableUtils } from '@org-quicko/sheet/zod';
import { z } from 'zod';
import { ${rowClassName} } from './${rowClassName}';

export const ${block.className} = Table.extend({
    name: z.literal(${GeneratorUtil.quote(block.name)}),
    rows: z.array(${rowClassName}.schema),
});

export type ${block.className} = z.infer<typeof ${block.className}>;
${this.util(block.className, methods)}`;
		const directory = path.join(tablesDir, block.isCommon ? "common" : "", GeneratorUtil.toKebabCase(block.name));
		FileUtil.write(path.join(directory, `${rowClassName}.ts`), row);
		FileUtil.write(path.join(directory, `${block.className}.ts`), table);
	}

	private static generateList(block: Block, listsDir: string): void {
		const itemClassName = block.className.replace(/List$/, "Item");
		const properties: Record<string, JsonSchema> = block.schema.properties?.items?.items?.properties ?? {};
		const items = Object.entries(properties).map(([key, valueSchema]) => `    ${GeneratorUtil.quote(key)}: ${this.toZod(valueSchema)},`);
		const methods = Object.keys(properties).map(
			(key) => `    valueOf${this.methodName(key)}: (list: ${block.className}) => ${itemClassName}.valueOf${this.methodName(key)}(list),

    add${this.methodName(key)}: (list: ${block.className}, value: Parameters<typeof ${itemClassName}.add${this.methodName(key)}>[1]) => ${itemClassName}.add${this.methodName(key)}(list, value),`,
		);

		const content =
			items.length === 0
				? `${GeneratorUtil.AUTO_GEN_COMMENT}import { List } from '@org-quicko/sheet/zod';
import { z } from 'zod';

export const ${block.className} = List.extend({
    name: z.literal(${GeneratorUtil.quote(block.name)}),
});

export type ${block.className} = z.infer<typeof ${block.className}>;
`
				: `${GeneratorUtil.AUTO_GEN_COMMENT}${this.coreImport(items.join("\n"))}import { defineItem, List } from '@org-quicko/sheet/zod';
import { z } from 'zod';

export const ${itemClassName} = defineItem({
${items.join("\n")}
});

export const ${block.className} = List.extend({
    name: z.literal(${GeneratorUtil.quote(block.name)}),
    items: z.array(${itemClassName}.schema),
});

export type ${block.className} = z.infer<typeof ${block.className}>;
${this.util(block.className, methods)}`;
		const directory = path.join(listsDir, block.isCommon ? "common" : "", GeneratorUtil.toKebabCase(block.name));
		FileUtil.write(path.join(directory, `${block.className}.ts`), content);
	}

	private static coreImport(code: string): string {
		const used = CORE_ZOD_TYPES.filter((type) => new RegExp(`\\b${type}\\b`).test(code));
		return used.length === 0 ? "" : `import { ${used.join(", ")} } from '@org-quicko/core/zod';\n`;
	}

	private static blockDir(block: Block): string {
		return `${block.entity === "table" ? "tables" : "lists"}${block.isCommon ? "/common" : ""}/${GeneratorUtil.toKebabCase(block.name)}`;
	}

	/**
	 * Writes the util of one bean, such as `OrdersSheetUtil`, or nothing if it has no methods.
	 */
	private static util(className: string, methods: string[]): string {
		if (methods.length === 0) {
			return "";
		}
		return `
/**
 * The methods of the generated \`${className}\` class, for its plain JSON.
 * No method changes the object it gets. A method that changes data returns a new object.
 */
export const ${className}Util = {
${methods.join("\n\n")}
};
`;
	}

	private static methodName(name: string): string {
		return GeneratorUtil.capitalize(GeneratorUtil.toCamelCase(name));
	}

	private static className(name: string, suffix: string): string {
		return GeneratorUtil.sanitizeName(GeneratorUtil.capitalize(GeneratorUtil.toCamelCase(name)), suffix);
	}
}
