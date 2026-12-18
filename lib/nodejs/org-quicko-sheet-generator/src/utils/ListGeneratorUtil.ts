import path from "path";
import { JsonSchema } from "../beans";
import { FileUtil } from "./FileUtil";
import { GeneratorUtil } from "./GeneratorUtil";

export class ListGeneratorUtil {
	/**
	 * Writes the zod bean of a list, and the util class that has an add method and a valueOf
	 * method for each key.
	 * @param blockSchema - The JSON Schema of the list
	 * @param blockName - The name of the list
	 * @param listsDir - The directory for all generated lists
	 * @param isCommon - True if more than one sheet uses the list
	 * @param sourceName - The name for files and types when sheets define different blocks with the same name.
	 */
	public static generate(blockSchema: JsonSchema, blockName: string, listsDir: string, isCommon: boolean, sourceName = blockName) {
		const listName = GeneratorUtil.className(sourceName, "List");

		const properties: Record<string, any> = blockSchema.properties?.items?.items?.properties ?? {};
		const keys = Object.keys(properties);

		// The value of an item is a primitive. A key with no type accepts each primitive.
		const structured = keys.find((key) => /JSONObject|JSONArray/.test(GeneratorUtil.getZodType(properties[key])));
		if (structured) {
			throw new Error(`The key "${structured}" of the list "${blockName}" has an object or an array as its value. The value of a list item must be a string, a number, a boolean or null.`);
		}
		const zodType = (key: string) => GeneratorUtil.getZodType(properties[key]).replace("JSONValue", "ItemValue");
		const typeScriptType = (key: string) => GeneratorUtil.getTypeScriptType(properties[key]).replace("JSONValue", "ItemValue");

		const items = keys.map((key) => `z.strictObject({ ${GeneratorUtil.propertyName(key)}: ${zodType(key)} })`);
		const itemsType = items.length > 1 ? `z.union([\n\t\t${items.join(",\n\t\t")},\n\t])` : GeneratorUtil.oneOf("z.union(", items);

		const gettersSetters = keys
			.map((key) => {
				const camelKey = GeneratorUtil.toCamelCase(key);
				const validVarName = GeneratorUtil.variableName(camelKey);
				const capitalizedKey = GeneratorUtil.capitalize(camelKey);
				const type = typeScriptType(key);
				return `
	static add${capitalizedKey}(list: ${listName}, ${validVarName}: ${type}): void {
		list.items.push({ ${GeneratorUtil.propertyName(key) === validVarName ? validVarName : `${GeneratorUtil.propertyName(key)}: ${validVarName}`} });
	}

	static valueOf${capitalizedKey}(list: ${listName}): ${type.includes(" | ") ? `(${type})` : type} | undefined {
		return ListUtil.getItem<List>(list, ${GeneratorUtil.literal(key)})?.${GeneratorUtil.propertyName(key) === key ? key : `[${GeneratorUtil.literal(key)}]`} as ${type.includes(" | ") ? `(${type})` : type} | undefined;
	}`;
			})
			.join("\n");

		const body = `export const ${listName} = List.extend({
	name: z.literal(${GeneratorUtil.literal(blockName)}),
	items: z.array(${itemsType}),
});

export type ${listName} = z.infer<typeof ${listName}>;

export class ${listName}Util {
	/** Creates the list with no items. */
	static create(): ${listName} {
		return { "@entity": "list", name: ${GeneratorUtil.literal(blockName)}, items: [] };
	}
${gettersSetters}
}
`;

		const content = `${GeneratorUtil.AUTO_GEN_COMMENT}import { ${/\bItemValue\b/.test(body) ? "ItemValue, " : ""}List${keys.length ? ", ListUtil" : ""} } from "@org-quicko/sheet";
import { z } from "zod";

${body}`;

		const listDirectory = path.join(listsDir, isCommon ? "common" : "", GeneratorUtil.toKebabCase(sourceName));
		FileUtil.write(path.join(listDirectory, `${listName}.ts`), content);
	}
}
