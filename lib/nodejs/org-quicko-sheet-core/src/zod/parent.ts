import { z } from "zod";
import { addChildIssues, metadataSchema, nameSchema } from "./common";
import { isSameName, toMethodNames } from "./utils/name";
import { createChildUtils } from "./utils/parent";

/**
 * The part of a definition that a sheet or workbook needs from its children.
 */
export type ChildDefinition = { readonly entity: "table" | "list" | "sheet"; readonly name: string; readonly schema: z.ZodType; create(): unknown };

type NamedJson = { "@entity": string; name: string };

/**
 * Builds the schema, `parse`, `create` and the child utils that a sheet and a workbook share.
 * @param entity - `sheet` or `workbook`
 * @param name - The name of the sheet or workbook
 * @param childrenKey - The key that holds the children: `blocks` or `sheets`
 * @param children - The definitions of the children
 * @param childrenSchema - Accepts any child, such as `z.array(blockJsonSchema)`
 * @returns The definition, as a plain object for the caller to type
 */
export function defineParent(entity: "sheet" | "workbook", name: string, childrenKey: "blocks" | "sheets", children: readonly ChildDefinition[], childrenSchema: z.ZodArray<z.ZodType<NamedJson>>): Record<string, unknown> {
	const schema = z.looseObject({
		"@entity": z.literal(entity),
		name: nameSchema(name),
		metadata: metadataSchema,
		[childrenKey]: childrenSchema.superRefine((childValues, ctx) => {
			childValues.forEach((childValue, childIndex) => {
				const child = children.find((definition) => isSameName(definition.name, childValue.name));
				if (child === undefined) return;
				if (child.entity !== childValue["@entity"]) {
					ctx.addIssue({ code: "custom", message: `"${child.name}" must be a ${child.entity}`, path: [childIndex, "@entity"] });
					return;
				}
				const result = child.schema.safeParse(childValue);
				if (!result.success) addChildIssues(ctx, result.error, [childIndex]);
			});
		}),
	});

	const childNames = children.map((child) => child.name);
	return {
		entity,
		name,
		schema,
		parse: (json: unknown) => schema.parse(json),
		create: () => ({ "@entity": entity, name, metadata: {}, [childrenKey]: children.map((child) => child.create()) }),
		...createChildUtils(childrenKey, childNames, toMethodNames(name, childNames)),
	};
}
