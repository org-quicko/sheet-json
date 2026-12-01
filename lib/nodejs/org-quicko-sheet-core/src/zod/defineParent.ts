import { z } from "zod";
import { AccessorName, isSameName, toAccessorNames } from "./accessorName";
import { addChildIssues, nameSchema } from "./validation";
import { ListJson, SheetJson, TableJson } from "./WorkbookJson";
import { metadataSchema } from "./workbookJsonSchema";

/**
 * The part of a definition that a sheet or workbook needs from its children.
 */
export type ChildDefinition = { readonly entity: "table" | "list" | "sheet"; readonly name: string; readonly schema: z.ZodType; create(): unknown };

type ChildJson<D> = D extends { entity: "table" } ? TableJson : D extends { entity: "list" } ? ListJson : D extends { entity: "sheet" } ? SheetJson : never;

/**
 * A getter and a setter for each child of a sheet or workbook.
 * A getter returns `null` when the child is missing. A setter replaces the child
 * with the same name, or adds it, and returns a new parent.
 */
export type ChildAccessors<P, D extends ChildDefinition> = {
	[Child in D as `get${AccessorName<Child["name"]>}`]: (parent: P) => ChildJson<Child> | null;
} & {
	[Child in D as `set${AccessorName<Child["name"]>}`]: <T extends P>(parent: T, child: ChildJson<Child>) => T;
};

type NamedJson = { "@entity": string; name: string };

type ParentJson = NamedJson & { [childrenKey: string]: unknown };

/**
 * Builds the schema, `parse`, `create` and the child accessors that a sheet and a workbook share.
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

	const definition: Record<string, unknown> = {
		entity,
		name,
		schema,
		parse: (json: unknown) => schema.parse(json),
		create: () => ({ "@entity": entity, name, metadata: {}, [childrenKey]: children.map((child) => child.create()) }),
	};

	const accessorNames = toAccessorNames(
		name,
		children.map((child) => child.name),
	);
	children.forEach((child, index) => {
		const getChildren = (parent: ParentJson) => parent[childrenKey] as NamedJson[];
		const findChildIndex = (parent: ParentJson) => getChildren(parent).findIndex((childValue) => isSameName(childValue.name, child.name));

		definition[`get${accessorNames[index]}`] = (parent: ParentJson) => getChildren(parent)[findChildIndex(parent)] ?? null;
		definition[`set${accessorNames[index]}`] = (parent: ParentJson, childValue: NamedJson) => {
			const childIndex = findChildIndex(parent);
			const childValues = getChildren(parent);
			return { ...parent, [childrenKey]: childIndex === -1 ? [...childValues, childValue] : childValues.map((current, i) => (i === childIndex ? childValue : current)) };
		};
	});

	return definition;
}
