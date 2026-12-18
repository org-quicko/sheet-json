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

		// The value of an item is a primitive or an array of primitives. A key with no type accepts each of them.
		const types = new Map(keys.map((key) => [key, ListGeneratorUtil.valueTypes(properties[key], key, blockName)]));
		const zodType = (key: string) => types.get(key)!.zod;
		const typeScriptType = (key: string) => types.get(key)!.typeScript;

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

	/**
	 * Converts the JSON Schema of the value of a list key to a zod type and a TypeScript type.
	 * @param field - The JSON Schema of the value
	 * @param key - The key of the list item
	 * @param blockName - The name of the list
	 * @returns The source code of the two types
	 * @throws Error if the value is an object, or an array that contains objects or arrays
	 */
	private static valueTypes(field: Record<string, any> | undefined, key: string, blockName: string): { zod: string; typeScript: string } {
		const refuse = (): never => {
			throw new Error(`The key "${key}" of the list "${blockName}" has a value that is not valid. The value of a list item must be a string, a number, a boolean, null, or an array of these.`);
		};
		const typesOf = (schema: Record<string, any> | undefined): string[] => [schema?.type].flat().filter((type) => type && type !== "null");

		const valueTypes = typesOf(field);
		if (valueTypes.includes("object")) {
			refuse();
		}
		if (!valueTypes.includes("array")) {
			return {
				zod: GeneratorUtil.getZodType(field).replace("JSONValue", "ItemValue"),
				typeScript: GeneratorUtil.getTypeScriptType(field).replace("JSONValue", "ItemValue"),
			};
		}

		const elementTypes = typesOf(field!.items);
		if (valueTypes.length > 1 || elementTypes.includes("object") || elementTypes.includes("array")) {
			refuse();
		}
		// An array with no item type accepts each primitive
		const typed = elementTypes.length > 0 || field!.items?.enum?.length;
		const elementZod = typed ? GeneratorUtil.getZodType(field!.items) : "z.union([z.string(), z.number(), z.boolean(), z.null()])";
		const elementType = typed ? GeneratorUtil.getTypeScriptType(field!.items) : "string | number | boolean | null";
		const nullable = [field!.type].flat().includes("null");
		return {
			zod: `z.array(${elementZod})${nullable ? ".nullable()" : ""}`,
			typeScript: `${elementType.includes(" | ") ? `(${elementType})` : elementType}[]${nullable ? " | null" : ""}`,
		};
	}
}
