import { Item, List } from "../beans";
import { ItemUtil } from "./ItemUtil";

/**
 * Functions to read and change the items of a {@link List}.
 *
 * @remarks
 * The functions change the list that you give. They do not make a copy.
 *
 * @example
 * ```ts
 * import { ListUtil } from "@in-org-quicko/sheet-core";
 *
 * const list = ListUtil.create("summary_list");
 * ListUtil.addItem(list, { currency: "INR" });
 *
 * ListUtil.getItem(list, "Currency"); // => { currency: "INR" }
 * ListUtil.getItem(list, "total"); // => null
 * ```
 */
export class ListUtil {
	/**
	 * Creates a list with no items.
	 * @param name - The name of the list.
	 * @returns The new list.
	 */
	static create(name: string): List {
		return { "@entity": "list", name, items: [] };
	}

	/**
	 * Gets all items of the list.
	 * @param list - The list to read.
	 * @returns The items.
	 */
	static getItems<L extends List>(list: L): L["items"] {
		return list.items;
	}

	/**
	 * Gets the item with the given key.
	 * @param list - The list to read.
	 * @param key - The key of the item. Case is ignored.
	 * @returns The item, or null if the list does not have it.
	 */
	static getItem<L extends List>(list: L, key: string): L["items"][number] | null {
		return list.items.find((item) => ItemUtil.getKey(item)?.toLowerCase() === key.toLowerCase()) ?? null;
	}

	/**
	 * Adds an item to the end of the list.
	 * @param list - The list to change.
	 * @param item - The item to add.
	 */
	static addItem<L extends List>(list: L, item: L["items"][number]): void {
		Item.parse(item);
		list.items.push(item);
	}

	/**
	 * Adds items to the end of the list.
	 * @param list - The list to change.
	 * @param items - The items to add.
	 */
	static addItems<L extends List>(list: L, items: L["items"]): void {
		for (const item of items) Item.parse(item);
		list.items.push(...items);
	}

	/**
	 * Replaces the item that has the same key. Does nothing if the list does not have it.
	 * The key must match exactly, with the same case.
	 * @param list - The list to change.
	 * @param item - The new item.
	 */
	static replaceItem<L extends List>(list: L, item: L["items"][number]): void {
		Item.parse(item);
		const index = list.items.findIndex((current) => ItemUtil.getKey(current) === ItemUtil.getKey(item));
		if (index !== -1) {
			list.items[index] = item;
		}
	}

	/**
	 * Removes an item by its index or by its key. Does nothing if the list does not have it.
	 * @param list - The list to change.
	 * @param indexOrKey - The index of the item, or its key. Case is ignored for a key.
	 */
	static removeItem(list: List, indexOrKey: number | string): void {
		if (typeof indexOrKey === "number") {
			list.items.splice(indexOrKey, 1);
			return;
		}
		const index = list.items.findIndex((item: Item) => ItemUtil.getKey(item)?.toLowerCase() === indexOrKey.toLowerCase());
		if (index !== -1) {
			list.items.splice(index, 1);
		}
	}
}
