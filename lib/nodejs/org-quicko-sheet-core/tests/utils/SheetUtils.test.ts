import { describe, expect, it } from 'vitest';
import { SheetUtils, TableUtils } from '../../src';
import {
  PaymentTable,
  paymentTableJson,
  settingsListJson,
  summarySheetJson,
  SummarySheet,
} from '../fixtures';

describe('SheetUtils', () => {
  const sheet = () => SummarySheet.parse(summarySheetJson());

  it('gets a block by its name, without regard to case, or by its index, like Sheet.getBlock', () => {
    expect(SheetUtils.getBlock(sheet(), 'PAYMENT_TABLE')?.name).toBe('payment_table');
    expect(SheetUtils.getBlock(sheet(), 1)?.name).toBe('settings_list');
    expect(SheetUtils.getBlock(sheet(), 'notes_list')).toBeNull();
    expect(() => SheetUtils.getBlock(sheet(), 2)).toThrow(RangeError);
  });

  it('replaces the block with the same name, and does nothing when there is none, like Sheet.replaceBlock', () => {
    const emptyTable = { ...paymentTableJson(), rows: [] };

    const replaced = SheetUtils.replaceBlock(sheet(), emptyTable);

    expect(TableUtils.length(SheetUtils.getBlock<PaymentTable>(replaced, 'payment_table')!)).toBe(
      0,
    );
    expect(SheetUtils.replaceBlock(SummarySheet.parse(summarySheetJson([])), emptyTable)).toEqual(
      SummarySheet.parse(summarySheetJson([])),
    );
  });

  it('adds and removes blocks without changing the given sheet', () => {
    const original = SummarySheet.parse(summarySheetJson([paymentTableJson()]));

    const added = SheetUtils.addBlock(original, settingsListJson());
    const removed = SheetUtils.removeBlock(original, 'payment_table');

    expect(SheetUtils.length(added)).toBe(2);
    expect(SheetUtils.length(removed)).toBe(0);
    expect(SheetUtils.removeBlock(original, 'notes_list')).toEqual(original);
    expect(SheetUtils.length(original)).toBe(1);
  });
});
