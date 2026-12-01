import { z } from "zod";
import { AccessorName, isSameName, toAccessorNames } from "./accessorName";
import { Fields, addChildIssues, nameSchema } from "./validation";
import { JsonValue, ListJson, Metadata } from "./WorkbookJson";
import { jsonValueSchema, metadataSchema } from "./workbookJsonSchema";

/**
 * A list definition: its zod schema, plus a getter and a setter for each item.
 * A setter replaces the item with the same key, or adds it, and returns a new list.
 */
export type ListDefinition<N extends string = string, I extends Fields = Fields> = {
	readonly entity: "list";
	readonly name: N;
	readonly schema: z.ZodType<ListJson>;
	parse(json: unknown): ListJson;
	/** Returns a list with no items. */
	create(): ListJson;
} & {
	[K in keyof I & string as `get${AccessorName<K>}`]: (list: ListJson) => z.output<I[K]> | undefined;
} & {
	[K in keyof I & string as `set${AccessorName<K>}`]: <L extends ListJson>(list: L, value: z.output<I[K]>) => L;
};

/** Returns the key of the item if it matches the given key without regard to case. */
const findMatchingKey = (item: Metadata, key: string): string | undefined => Object.keys(item).find((itemKey) => isSameName(itemKey, key));

/**
 * Defines a list block by its name and the items it can hold.
 *
 * The result has a zod schema for the list, and a getter and a setter for each item:
 * `getCurrency(list)` and `setCurrency(list, value)`. Keys match without regard to case,
 * like `List.getItem`. A setter returns a new list and does not change the list it gets.
 *
 * @param name - The list name, such as `settings_list`
 * @param items - Each item key mapped to the zod schema of its value
 * @throws `Error` if two keys give the same accessor name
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

	const definition: Record<string, unknown> = {
		entity: "list",
		name,
		schema,
		parse: (json: unknown) => schema.parse(json),
		create: (): ListJson => ({ "@entity": "list", name, metadata: {}, items: [] }),
	};
	toAccessorNames(name, keys).forEach((accessorName, keyIndex) => {
		const key = keys[keyIndex];
		const findItemIndex = (list: ListJson) => list.items.findIndex((item) => findMatchingKey(item, key) !== undefined);

		definition[`get${accessorName}`] = (list: ListJson) => {
			const item = list.items[findItemIndex(list)];
			return item === undefined ? undefined : item[findMatchingKey(item, key)!];
		};
		definition[`set${accessorName}`] = (list: ListJson, value: JsonValue) => {
			const itemIndex = findItemIndex(list);
			if (itemIndex === -1) {
				return { ...list, items: [...list.items, { [key]: value }] };
			}
			const updatedItem = { [findMatchingKey(list.items[itemIndex], key)!]: value };
			return { ...list, items: list.items.map((item, index) => (index === itemIndex ? updatedItem : item)) };
		};
	});

	return definition as ListDefinition<N, I>;
}
