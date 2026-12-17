import { describe, expect, it } from 'vitest';
import { Item, List } from '../../src';

describe('Item', () => {
  it('keeps the order and primitive values of list items', () => {
    const items = [{ currency: 'INR' }, { amount: 0 }, { paid: false }, { note: null }];
    const list = List.parse({ '@entity': 'list', name: 'settings', items });
    expect(list.items).toEqual(items);
  });

  it('accepts empty records and preserves multiple entries', () => {
    const input = { currency: 'INR', amount: 10 };
    expect(Item.parse({})).toEqual({});
    expect(Item.parse(input)).toEqual(input);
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
