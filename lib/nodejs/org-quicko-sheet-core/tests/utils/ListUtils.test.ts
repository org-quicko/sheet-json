import { describe, expect, it } from 'vitest';
import { ListUtils } from '../../src';
import { settingsListJson, SettingsList } from '../fixtures';

describe('ListUtils', () => {
  const list = () => SettingsList.parse(settingsListJson());

  it('gets an item by its key, without regard to case, or null, like List.getItem', () => {
    expect(ListUtils.getItem(list(), 'CURRENCY')).toEqual({ currency: 'INR' });
    expect(ListUtils.getItem(list(), 'region')).toBeNull();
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
    const target = list();
    const items = target.items;
    ListUtils.addItems(target, [{ currency: 'EUR' }, { region: 'south' }]);
    ListUtils.removeItem(target, 1);
    ListUtils.removeItem(target, 'CURRENCY');
    expect(items).toEqual([{ region: 'south' }]);
  });
});
