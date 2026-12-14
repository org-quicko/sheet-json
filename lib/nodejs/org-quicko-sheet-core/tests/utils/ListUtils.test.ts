import { describe, expect, it } from 'vitest';
import { ListUtils } from '../../src';
import { settingsListJson, SettingsList } from '../fixtures';

describe('ListUtils', () => {
  const list = () => SettingsList.parse(settingsListJson());

  it('gets an item by its key, without regard to case, or null, like List.getItem', () => {
    expect(ListUtils.getItem(list(), 'CURRENCY')).toEqual({ currency: 'INR' });
    expect(ListUtils.getItem(list(), 'region')).toBeNull();
  });

  it('replaces the item with the same key, and does nothing when there is none, like List.replaceItem', () => {
    expect(
      ListUtils.getItem(ListUtils.replaceItem(list(), { currency: 'USD' }), 'currency'),
    ).toEqual({ currency: 'USD' });
    expect(ListUtils.replaceItem(list(), { region: 'south' })).toEqual(list());
  });

  it('removes an item by its index or its key', () => {
    expect(ListUtils.getItems(ListUtils.removeItem(list(), 0))).toEqual([{ max_retries: 3 }]);
    expect(ListUtils.getItems(ListUtils.removeItem(list(), 'MAX_RETRIES'))).toEqual([
      { currency: 'INR' },
    ]);
  });

  it('adds items without changing the given list', () => {
    const original = list();

    const added = ListUtils.addItems(ListUtils.addItem(original, { currency: 'USD' }), [
      { max_retries: 1 },
    ]);

    expect(ListUtils.length(added)).toBe(4);
    expect(original).toEqual(list());
  });
});
