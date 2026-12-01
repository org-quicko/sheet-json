import { z } from "zod";
import { ListUtils } from "../utils/ListUtils";
import { MethodName, NameUtils } from "../utils/NameUtils";
import { JsonValue, jsonValueSchema } from "./BaseObject";
import type { ListJson } from "./List";

/**
 * One list item: an object with one key and its value.
 */
export type Item = { [key: string]: JsonValue };

/**
 * Accepts any item.
 */
export const itemSchema: z.ZodType<Item> = z.record(z.string(), jsonValueSchema);

/**
 * The items of one list: their schema, and a `valueOf` and an `add` method for each key,
 * like a generated list class. `add` returns a new list and does not change the list it gets.
 */
export type ItemDefinition<I extends Record<string, z.ZodType>> = {
	readonly schema: z.ZodType<Item>;
} & {
	[K in keyof I & string as `valueOf${MethodName<K>}`]: (list: ListJson) => z.output<I[K]> | undefined;
} & {
	[K in keyof I & string as `add${MethodName<K>}`]: <L extends ListJson>(list: L, value: z.output<I[K]>) => L;
};

/**
 * Defines the items of one list by their keys.
 *
 * Use `schema` for the list's items. It accepts an item only if its key is one of the
 * defined keys and its value matches. Use `valueOfCurrency(list)` and `addCurrency(list, value)`
 * to read and add items, the same names as the generated list class.
 *
 * @param items - Each item key mapped to the zod schema of its value
 */
export function defineItem<I extends Record<string, z.ZodType>>(items: I): ItemDefinition<I> {
	const itemSchemas = Object.entries(items).map(([key, valueSchema]) => z.strictObject({ [key]: valueSchema }));

	const definition: Record<string, unknown> = {
		schema: z.union(itemSchemas as unknown as [z.ZodType, ...z.ZodType[]]),
	};
	Object.keys(items).forEach((key) => {
		const methodName = NameUtils.toMethodName(key);
		definition[`valueOf${methodName}`] = (list: ListJson) => {
			const item = ListUtils.getItem(list, key);
			return item === null ? undefined : Object.values(item)[0];
		};
		definition[`add${methodName}`] = (list: ListJson, value: JsonValue) => ListUtils.addItem(list, { [key]: value });
	});
	return definition as ItemDefinition<I>;
}
