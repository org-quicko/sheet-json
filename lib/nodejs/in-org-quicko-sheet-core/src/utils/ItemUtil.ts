import { Item, ItemValue } from "../beans";

/**
 * Functions to create and read an {@link Item} of a list. An item is an object with one key.
 *
 * @example
 * ```ts
 * import { ItemUtil } from "@in-org-quicko/sheet-core";
 *
 * const item = ItemUtil.create("total_orders", 2);
 *
 * ItemUtil.getKey(item); // => "total_orders"
 * ItemUtil.getValue(item); // => 2
 * ```
 */
export class ItemUtil {
	/**
	 * Creates an item.
	 * @param key - The key of the item.
	 * @param value - The value of the item: a primitive or an array of primitives. It cannot be an object.
	 * @returns The new item.
	 */
	static create(key: string, value: ItemValue): Item {
		return { [key]: value };
	}

	/**
	 * Gets the key of an item.
	 * @param item - The item to read.
	 * @returns The key.
	 */
	static getKey(item: Item): string {
		return Object.keys(item)[0];
	}

	/**
	 * Gets the value of an item.
	 * @param item - The item to read.
	 * @returns The value.
	 */
	static getValue(item: Item): ItemValue {
		return Object.values(item)[0];
	}

	/**
	 * Gets the value of an item as a boolean.
	 * @param item - The item to read.
	 * @returns `false` for `false`, `0`, an empty string or `null`. `true` for all other values.
	 */
	static getBooleanValue(item: Item): boolean {
		return Boolean(ItemUtil.getValue(item));
	}

	/**
	 * Gets the value of an item as a number.
	 * @param item - The item to read.
	 * @returns The number, or `NaN` if the value cannot become a number.
	 */
	static getNumberValue(item: Item): number {
		return Number(ItemUtil.getValue(item));
	}

	/**
	 * Gets the value of an item as a string.
	 * @param item - The item to read.
	 * @returns The value as text. `null` gives `"null"`.
	 */
	static getStringValue(item: Item): string {
		return String(ItemUtil.getValue(item));
	}

	/**
	 * Tells if two items are equal. The keys are compared without regard to case. The values must be identical.
	 * @param first - The first item.
	 * @param second - The second item.
	 * @returns `true` if the items are equal.
	 */
	static equals(first: Item, second: Item): boolean {
		return ItemUtil.getKey(first).toLowerCase() === ItemUtil.getKey(second).toLowerCase() && ItemUtil.getValue(first) === ItemUtil.getValue(second);
	}
}
