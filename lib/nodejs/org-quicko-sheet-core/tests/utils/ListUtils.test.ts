import { describe, expect, expectTypeOf, it } from 'vitest';
import { type List, ListUtils } from '../../src';
import { settingsListJson, SettingsList } from '../fixtures';

describe('ListUtils', () => {
  const list = () => SettingsList.parse(settingsListJson());

  it('keeps the list unchanged when a write includes an invalid item', () => {
    const target = list();
    const before = structuredClone(target.items);
    const invalid = { currency: 'USD', amount: 1 };
    expect(() => ListUtils.addItem(target, {})).toThrow();
    expect(() => ListUtils.addItems(target, [{ region: 'south' }, invalid])).toThrow();
    expect(() => ListUtils.replaceItem(target, invalid)).toThrow();
    expect(target.items).toEqual(before);
  });

  it('returns null for a different case or a missing key', () => {
    const missing = ListUtils.getItem(list(), 'CURRENCY');
    expect(missing).toBeNull();
    expectTypeOf(missing).toEqualTypeOf<null>();
    expect(ListUtils.getItem(list(), 'region')).toBeNull();
  });

  it('keeps the matching item type and requires exact case for replacement', () => {
    const target = list();
    const item = ListUtils.getItem(target, 'currency');
    expectTypeOf(item).toEqualTypeOf<{ currency: string } | null>();
    ListUtils.replaceItem(target, { CURRENCY: 'USD' });
    expect(ListUtils.getItem(target, 'currency')).toEqual({ currency: 'INR' });
  });

  it('replaces the first matching item and ignores missing keys', () => {
    const target = list();
    const items = target.items;
    ListUtils.addItem(target, { currency: 'EUR' });
    ListUtils.replaceItem(target, { currency: 'USD' });
    ListUtils.replaceItem(target, { region: 'south' });
    expect(items).toEqual([{ currency: 'USD' }, { max_retries: 3 }, { currency: 'EUR' }]);
  });

  it('adds items and removes them by index or key in place', () => {
    const target: List = list();
    const items = target.items;
    ListUtils.addItems(target, [{ currency: 'EUR' }, { region: 'south' }]);
    ListUtils.removeItem(target, 1);
    ListUtils.addItem(target, { CURRENCY: 'USD' });
    expect(ListUtils.getItem(target, 'CURRENCY')).toEqual({ CURRENCY: 'USD' });
    ListUtils.removeItem(target, 'currency');
    expect(items).toEqual([{ region: 'south' }, { CURRENCY: 'USD' }]);
    ListUtils.removeItem(target, 'CURRENCY');
    expect(items).toEqual([{ region: 'south' }]);
  });
});
