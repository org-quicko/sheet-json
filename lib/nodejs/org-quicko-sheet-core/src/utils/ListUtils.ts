import type { Item } from '../beans/Item';
import type { List } from '../beans/List';
import { NameUtils } from './NameUtils';

const hasKey = (item: Item, key: string): boolean =>
  Object.keys(item).some((itemKey) => NameUtils.isSameName(itemKey, key));

/**
 * The methods of `List`, for a list in plain JSON.
 * Keys match without regard to case.
 */
export const ListUtils = {
  /**
   * @returns The first item with the key, or `null` if the list has no such item.
   */
  getItem(list: List, key: string): Item | null {
    return list.items.find((item) => hasKey(item, key)) ?? null;
  },

  addItem(list: List, item: Item): void {
    list.items.push(item);
  },

  addItems(list: List, items: Item[]): void {
    for (let i = 0, count = items.length; i < count; i++) list.items.push(items[i]);
  },

  /**
   * Replaces the item with the same key. If there is no such item, the list stays the same.
   */
  replaceItem(list: List, item: Item): void {
    const [key] = Object.keys(item);
    const index = list.items.findIndex((current) => hasKey(current, key));
    if (index !== -1) list.items[index] = item;
  },

  /**
   * Removes the item at the index, or every item with the key.
   */
  removeItem(list: List, indexOrKey: number | string): void {
    if (typeof indexOrKey === 'number') {
      list.items.splice(indexOrKey, 1);
      return;
    }
    for (let index = list.items.length - 1; index >= 0; index--) {
      if (hasKey(list.items[index], indexOrKey)) list.items.splice(index, 1);
    }
  },
};
