import { Item } from '../beans/Item';
import type { List } from '../beans/List';

type MatchingItem<I, K extends string> = I extends Item ? K extends keyof I ? I : never : never;

/** Finds the first item with the exact key. */
function getItem<L extends List, K extends string>(
  list: L,
  key: K,
): (string extends K ? L['items'][number] : MatchingItem<L['items'][number], K>) | null;
function getItem(list: List, key: string): Item | null {
  return list.items.find((item) => Object.hasOwn(item, key)) ?? null;
}

export const ListUtils = {
  getItem,

  addItem(list: List, item: Item): void {
    Item.parse(item);
    list.items.push(item);
  },

  addItems(list: List, items: Item[]): void {
    for (const item of items) Item.parse(item);
    for (let i = 0, count = items.length; i < count; i++) list.items.push(items[i]);
  },

  /**
   * Replaces the first item with the exact key. If there is no such item, the list stays the same.
   */
  replaceItem(list: List, item: Item): void {
    const [key] = Object.keys(Item.parse(item));
    const index = list.items.findIndex((current) => Object.hasOwn(current, key));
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
      if (Object.hasOwn(list.items[index], indexOrKey)) list.items.splice(index, 1);
    }
  },
};
