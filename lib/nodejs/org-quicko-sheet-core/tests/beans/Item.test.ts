import { describe, expect, it } from 'vitest';
import { SettingsItem, settingsListJson, SettingsList } from '../fixtures';

describe('defineItem', () => {
  const settings = () => SettingsList.parse(settingsListJson());

  it('reads a value by its key, without regard to case, like a generated list class', () => {
    const list = SettingsList.parse({ ...settings(), items: [{ CURRENCY: 'USD' }] });

    expect(SettingsItem.valueOfCurrency(settings())).toBe('INR');
    expect(SettingsItem.valueOfCurrency(list)).toBe('USD');
    expect(list.items).toEqual([{ CURRENCY: 'USD' }]);
    expect(SettingsItem.valueOfMaxRetries({ ...settings(), items: [] })).toBeUndefined();
  });

  it('adds an item and leaves the given list as it was', () => {
    const list = { ...settings(), items: [] };

    const added = SettingsItem.addMaxRetries(list, 5);

    expect(SettingsItem.valueOfMaxRetries(added)).toBe(5);
    expect(list.items).toEqual([]);
  });

  it('has a schema that rejects a value of the wrong type', () => {
    expect(SettingsItem.schema.safeParse({ MAX_RETRIES: 'three' }).success).toBe(false);
  });

  it('keeps new keys from the backend', () => {
    const list = SettingsList.parse({ ...settings(), items: [{ region: 'south' }] });
    expect(list.items).toEqual([{ region: 'south' }]);
  });
});
