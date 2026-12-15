import { describe, expect, expectTypeOf, it } from 'vitest';
import { SettingsItem, settingsListJson, SettingsList, SettingsListUtil } from '../fixtures';

describe('defineItem', () => {
  const settings = () => SettingsList.parse(settingsListJson());

  it('reads a value by its key, without regard to case', () => {
    const list = SettingsList.parse({ ...settings(), items: [{ CURRENCY: 'USD' }] });

    expect(SettingsListUtil.getCurrency(settings())).toBe('INR');
    expect(SettingsListUtil.getCurrency(list)).toBe('USD');
    expect(list.items).toEqual([{ CURRENCY: 'USD' }]);
  });

  it('returns null for a key that the list does not have', () => {
    expect(SettingsListUtil.getMaxRetries({ ...settings(), items: [] })).toBeNull();
  });

  it('replaces an item that is already in the list, and keeps its key and position', () => {
    const list = SettingsList.parse({ ...settings(), items: [{ MAX_RETRIES: 3 }, { currency: 'INR' }] });

    const updated = SettingsListUtil.setMaxRetries(list, 5);

    expect(SettingsListUtil.getMaxRetries(updated)).toBe(5);
    expect(updated.items).toEqual([{ MAX_RETRIES: 5 }, { currency: 'INR' }]);
  });

  it('adds an item that is not in the list, and leaves the given list as it was', () => {
    const list = { ...settings(), items: [] };

    const updated = SettingsListUtil.setMaxRetries(list, 5);

    expect(updated.items).toEqual([{ max_retries: 5 }]);
    expect(list.items).toEqual([]);
  });

  it('has a schema that rejects a value of the wrong type', () => {
    expect(SettingsItem.safeParse({ MAX_RETRIES: 'three' }).success).toBe(false);
  });

  it('keeps new keys from the backend', () => {
    const list = SettingsList.parse({ ...settings(), items: [{ region: 'south' }] });
    expect(list.items).toEqual([{ region: 'south' }]);
  });

  it('types each getter and setter from its item schema', () => {
    expectTypeOf(SettingsListUtil.getMaxRetries).returns.toEqualTypeOf<number | null>();
    // @ts-expect-error a value of the wrong type is rejected
    SettingsListUtil.setCurrency(settings(), 5);
  });
});
