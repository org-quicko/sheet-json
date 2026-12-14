import type { Item } from '../beans/Item';
import type { List } from '../beans/List';
import { NameUtils } from './NameUtils';

const hasKey = (item: Item, key: string): boolean =>
  Object.keys(item).some((itemKey) => NameUtils.isSameName(itemKey, key));

/**
 * The methods of `List`, for a list in plain JSON.
 * Keys match without regard to case. No method changes the list it gets.
 * A method that changes data returns a new list.
 */
export const ListUtils = {
  getItems(list: List): Item[] {
    return list.items;
  },

  /**
   * @returns The first item with the key, or `null` if the list has no such item.
   */
  getItem(list: List, key: string): Item | null {
    return list.items.find((item) => hasKey(item, key)) ?? null;
  },

  addItem<L extends List>(list: L, item: Item): L {
    return { ...list, items: [...list.items, item] };
  },

  addItems<L extends List>(list: L, items: Item[]): L {
    return { ...list, items: [...list.items, ...items] };
  },

  /**
   * Replaces the item with the same key. If there is no such item, the list stays the same.
   */
  replaceItem<L extends List>(list: L, item: Item): L {
    const [key] = Object.keys(item);
    return {
      ...list,
      items: list.items.map((currentItem) => (hasKey(currentItem, key) ? item : currentItem)),
    };
  },

  /**
   * Removes the item at the index, or every item with the key.
   */
  removeItem<L extends List>(list: L, indexOrKey: number | string): L {
    const keep = (item: Item, index: number) =>
      typeof indexOrKey === 'number' ? index !== indexOrKey : !hasKey(item, indexOrKey);
    return { ...list, items: list.items.filter(keep) };
  },

  length(list: List): number {
    return list.items.length;
  },
};
