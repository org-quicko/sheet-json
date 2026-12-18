import path from "path";
import { JsonSchema } from "../beans/JsonSchema";
import { FileUtil } from "./FileUtil";
import { GeneratorUtil } from "./GeneratorUtil";
import { SchemaRefResolverUtil } from "./SchemaRefResolverUtil";

export class WorkbookGeneratorUtil {
	/**
	 * Writes the zod bean of a workbook, and the util class that has an add method and a get
	 * method for each sheet.
	 * @param schema - The JSON Schema of the workbook
	 * @param sheetSchemas - The JSON Schema of each sheet, or a reference to it
	 * @param workbookDir - The directory for the generated workbook
	 */
	public static generate(schema: JsonSchema, sheetSchemas: JsonSchema[], workbookDir: string): void {
		const workbookName = GeneratorUtil.getFirstEnum(schema, "name");
		const workbookClassName = GeneratorUtil.className(workbookName, "Workbook");

		const sheets = sheetSchemas.map((sheetSchema) => {
			const name = GeneratorUtil.getFirstEnum(SchemaRefResolverUtil.resolveIfRef(sheetSchema, schema)!, "name");
			return { name, className: GeneratorUtil.className(name, "Sheet"), methodName: GeneratorUtil.capitalize(GeneratorUtil.toCamelCase(name)) };
		});

		const imports = sheets
			.map((sheet) => `import { ${sheet.className}, ${sheet.className}Util } from "../sheets/${GeneratorUtil.toKebabCase(sheet.name)}/${sheet.className}";`)
			.join("\n");

		const accessors = sheets
			.map(
				(sheet) => `
	static add${sheet.methodName}(workbook: ${workbookClassName}, sheet: ${sheet.className}): void {
		WorkbookUtil.addSheet(workbook, sheet);
	}

	/** Gets the sheet, or null if the workbook does not have it. */
	static get${sheet.methodName}(workbook: ${workbookClassName}): ${sheet.className} | null {
		return WorkbookUtil.getSheet(workbook, ${GeneratorUtil.literal(sheet.name)}) as ${sheet.className} | null;
	}`,
			)
			.join("\n");

		const sheetSchemaNames = GeneratorUtil.oneOf(
			`z.discriminatedUnion("name", `,
			sheets.map((sheet) => sheet.className),
		);

		const content = `${GeneratorUtil.AUTO_GEN_COMMENT}import { Workbook${sheets.length ? ", WorkbookUtil" : ""} } from "@org-quicko/sheet";
import { z } from "zod";
${imports}

export const ${workbookClassName} = Workbook.extend({
	name: z.literal(${GeneratorUtil.literal(workbookName)}),
	sheets: z.array(${sheetSchemaNames}),
});

export type ${workbookClassName} = z.infer<typeof ${workbookClassName}>;

export class ${workbookClassName}Util {
	/** Creates the workbook with each of its sheets and blocks, and no rows or items. */
	static create(): ${workbookClassName} {
		return {
			"@entity": "workbook",
			name: ${GeneratorUtil.literal(workbookName)},
			sheets: [${sheets.map((sheet) => `${sheet.className}Util.create()`).join(", ")}],
		};
	}
${accessors}
}
`;

		FileUtil.write(path.join(workbookDir, `${workbookClassName}.ts`), content);
	}
}
