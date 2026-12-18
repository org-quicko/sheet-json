import { describe, expect, it } from 'vitest';
import { Item, List } from '../../src';

describe('Item', () => {
  it('keeps the order and primitive values of list items', () => {
    const items = [{ currency: 'INR' }, { amount: 0 }, { paid: false }, { note: null }];
    const list = List.parse({ '@entity': 'list', name: 'settings', items });
    expect(list.items).toEqual(items);
  });

  it('rejects lists with empty or multi-key items', () => {
    for (const item of [{}, { currency: 'INR', amount: 10 }]) {
      expect(Item.safeParse(item).success).toBe(false);
      expect(List.safeParse({ '@entity': 'list', name: 'settings', items: [item] }).success).toBe(false);
    }
  });

  it('rejects arrays as items', () => {
    expect(Item.safeParse([]).success).toBe(false);
  });

  it('keeps an explicitly unset value in memory', () => {
    expect(Item.parse({ key: undefined })).toStrictEqual({ key: undefined });
  });

  it('rejects nested values, functions and non-finite numbers', () => {
    for (const value of [[], { amount: 1 }, () => null, Infinity]) {
      expect(Item.safeParse({ key: value }).success).toBe(false);
    }
  });
});
