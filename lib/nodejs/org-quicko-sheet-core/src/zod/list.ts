import { z } from "zod";
import { Fields, Metadata, addChildIssues, jsonValueSchema, metadataSchema, nameSchema } from "./common";
import { ListUtils, createListUtils } from "./utils/list";
import { isSameName, toMethodNames } from "./utils/name";

/**
 * A list block as plain JSON. Each item is an object with one key.
 */
export type ListJson = {
	"@entity": "list";
	name: string;
	metadata?: Metadata;
	items: Metadata[];
};

/**
 * Accepts any list block. Keys that it does not know are kept.
 */
export const listJsonSchema = z.looseObject({
	"@entity": z.literal("list"),
	name: z.string(),
	metadata: metadataSchema,
	items: z.array(z.record(z.string(), jsonValueSchema)),
});

/**
 * A list definition: its zod schema, plus a getter and a setter util for each item.
 */
export type ListDefinition<N extends string = string, I extends Fields = Fields> = {
	readonly entity: "list";
	readonly name: N;
	readonly schema: z.ZodType<ListJson>;
	parse(json: unknown): ListJson;
	/** Returns a list with no items. */
	create(): ListJson;
} & ListUtils<I>;

/**
 * Defines a list block by its name and the items it can hold.
 *
 * The result has a zod schema for the list, and a getter and a setter util for each item:
 * `getCurrency(list)` and `setCurrency(list, value)`. Keys match without regard to case,
 * like `List.getItem`. A setter returns a new list and does not change the list it gets.
 *
 * @param name - The list name, such as `settings_list`
 * @param items - Each item key mapped to the zod schema of its value
 * @throws `Error` if two keys give the same util name
 */
export function defineList<const N extends string, I extends Fields>(name: N, items: I): ListDefinition<N, I> {
	const keys = Object.keys(items);

	const schema = z.looseObject({
		"@entity": z.literal("list"),
		name: nameSchema(name),
		metadata: metadataSchema,
		items: z.array(z.record(z.string(), jsonValueSchema)).superRefine((listItems, ctx) => {
			listItems.forEach((item, itemIndex) => {
				Object.entries(item).forEach(([itemKey, value]) => {
					const definedKey = keys.find((key) => isSameName(key, itemKey));
					const result = definedKey === undefined ? undefined : items[definedKey].safeParse(value);
					if (result && !result.success) addChildIssues(ctx, result.error, [itemIndex, itemKey]);
				});
			});
		}),
	}) as unknown as z.ZodType<ListJson>;

	return {
		entity: "list",
		name,
		schema,
		parse: (json: unknown) => schema.parse(json),
		create: (): ListJson => ({ "@entity": "list", name, metadata: {}, items: [] }),
		...createListUtils<I>(keys, toMethodNames(name, keys)),
	} as ListDefinition<N, I>;
}
