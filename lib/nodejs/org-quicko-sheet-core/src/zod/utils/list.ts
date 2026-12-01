import type { z } from "zod";
import type { Fields, JsonValue, Metadata } from "../common";
import type { ListJson } from "../list";
import { MethodName, isSameName } from "./name";

/**
 * Utils for the items of a list: a getter and a setter for each key.
 * Keys match without regard to case, like `List.getItem`. A setter replaces the item
 * with the same key, or adds it, and returns a new list.
 */
export type ListUtils<I extends Fields> = {
	[K in keyof I & string as `get${MethodName<K>}`]: (list: ListJson) => z.output<I[K]> | undefined;
} & {
	[K in keyof I & string as `set${MethodName<K>}`]: <L extends ListJson>(list: L, value: z.output<I[K]>) => L;
};

/** Returns the key of the item if it matches the given key without regard to case. */
const findMatchingKey = (item: Metadata, key: string): string | undefined => Object.keys(item).find((itemKey) => isSameName(itemKey, key));

/**
 * Creates the utils of a list.
 * @param keys - The item keys
 * @param methodNames - The util name part of each key, from `toMethodNames`
 */
export const createListUtils = <I extends Fields>(keys: string[], methodNames: string[]): ListUtils<I> => {
	const listUtils: Record<string, unknown> = {};
	methodNames.forEach((methodName, keyIndex) => {
		const key = keys[keyIndex];
		const findItemIndex = (list: ListJson) => list.items.findIndex((item) => findMatchingKey(item, key) !== undefined);

		listUtils[`get${methodName}`] = (list: ListJson) => {
			const item = list.items[findItemIndex(list)];
			return item === undefined ? undefined : item[findMatchingKey(item, key)!];
		};
		listUtils[`set${methodName}`] = (list: ListJson, value: JsonValue) => {
			const itemIndex = findItemIndex(list);
			if (itemIndex === -1) {
				return { ...list, items: [...list.items, { [key]: value }] };
			}
			const updatedItem = { [findMatchingKey(list.items[itemIndex], key)!]: value };
			return { ...list, items: list.items.map((item, index) => (index === itemIndex ? updatedItem : item)) };
		};
	});
	return listUtils as ListUtils<I>;
};
