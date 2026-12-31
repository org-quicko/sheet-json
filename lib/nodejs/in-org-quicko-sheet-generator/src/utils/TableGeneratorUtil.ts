import path from "path";
import { JsonSchema } from "../beans/JsonSchema";
import { FileUtil } from "./FileUtil";
import { GeneratorUtil } from "./GeneratorUtil";

export class TableGeneratorUtil {
	/**
	 * Writes the zod beans of a table and its row, and the util classes that have the methods of
	 * the table and the getters and setters of the row.
	 * @param blockSchema - The JSON Schema of the table
	 * @param blockName - The name of the table
	 * @param tablesDir - The directory for all generated tables
	 * @param isCommon - True if more than one sheet uses the table
	 * @param sourceName - The name for files and types when sheets define different blocks with the same name.
	 */
	public static generate(blockSchema: JsonSchema, blockName: string, tablesDir: string, isCommon: boolean, sourceName = blockName) {
		const tableName = GeneratorUtil.className(sourceName, "Table");
		const rowName = tableName.replace(/Table$/, "Row");

		const headerItems = blockSchema.properties?.header?.items;
		const header: string[] = Array.isArray(headerItems) ? headerItems.map((item) => {
			const name = item.enum?.[0];
			if (typeof name !== "string") throw new Error("Table headers must be strings.");
			return name;
		}) : [];
		const columns: Record<string, any>[] = blockSchema.properties?.rows?.items?.items ?? [];

		const tableDirectory = path.join(tablesDir, isCommon ? "common" : "", GeneratorUtil.toKebabCase(sourceName));

		const tableContent = `${GeneratorUtil.AUTO_GEN_COMMENT}import { Table, TableUtil } from "@in-org-quicko/sheet-core";
import { z } from "zod";
import { ${rowName} } from "./${rowName}";

/** Parsing drops the columns after the last column of the schema. */
export const ${tableName} = Table.extend({
	name: z.literal(${GeneratorUtil.literal(blockName)}),
	header: z.array(z.unknown()).transform((names) => names.slice(0, ${header.length})).pipe(z.tuple([${header.map((column) => `z.literal(${GeneratorUtil.literal(column)})`).join(", ")}])),
	rows: z.array(z.array(z.unknown()).transform((cells) => cells.slice(0, ${header.length})).pipe(${rowName})).nullish().transform((rows) => rows ?? []),
});

export type ${tableName} = z.infer<typeof ${tableName}>;

export class ${tableName}Util {
	/** Creates the table with its header and no rows. */
	static create(): ${tableName} {
		return { "@entity": "table", name: ${GeneratorUtil.literal(blockName)}, header: [${header.map((column) => GeneratorUtil.literal(column)).join(", ")}], rows: [] };
	}

	static getRow(table: ${tableName}, index: number): ${rowName} {
		return TableUtil.getRow(table, index);
	}

	static addRow(table: ${tableName}, row: Partial<${rowName}>): void {
		TableUtil.addRow(table, ${rowName}.parse(row));
	}

	static replaceRow(table: ${tableName}, index: number, row: Partial<${rowName}>): void {
		TableUtil.replaceRow(table, index, ${rowName}.parse(row));
	}
}
`;
		FileUtil.write(path.join(tableDirectory, `${tableName}.ts`), tableContent);

		const cells = header.map((column, index) => `\n\t${GeneratorUtil.getZodType(columns[index])}, // ${column}`).join("");

		const gettersSetters = header
			.map((column, index) => {
				const camelCaseHeader = GeneratorUtil.toCamelCase(String(column));
				const validVarName = GeneratorUtil.variableName(camelCaseHeader);
				const methodName = GeneratorUtil.capitalize(camelCaseHeader);
				const type = `${rowName}[${index}]`;
				return `
	static get${methodName}(row: ${rowName}): ${type};
	static get${methodName}(row: Partial<${rowName}>): ${type} | undefined;
	static get${methodName}(row: Partial<${rowName}>): ${type} | undefined {
		return row[${index}];
	}

	static set${methodName}(row: Partial<${rowName}>, ${validVarName}: ${type}): void {
		row[${index}] = ${validVarName};
	}`;
			})
			.join("\n");

		const rowBody = `export const ${rowName} = z.tuple([${cells}${cells ? "\n" : ""}]);

export type ${rowName} = z.infer<typeof ${rowName}>;

export class ${rowName}Util {
	/** Creates an empty row. Set the cells with the set methods. */
	static create(): Partial<${rowName}> {
		return [];
	}
${gettersSetters}
}
`;
		const rowContent = `${GeneratorUtil.AUTO_GEN_COMMENT}import { z } from "zod";

${rowBody}`;
		FileUtil.write(path.join(tableDirectory, `${rowName}.ts`), rowContent);
	}
}
