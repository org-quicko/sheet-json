import { describe, expect, it } from 'vitest';
import { SheetUtils } from '../../src';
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

  it('adds, replaces and removes blocks in the same sheet', () => {
    const target = SummarySheet.parse(summarySheetJson([]));
    const blocks = target.blocks;
    const table = PaymentTable.parse(paymentTableJson());
    SheetUtils.replaceBlock(target, table);
    expect(blocks).toHaveLength(0);
    SheetUtils.addBlock(target, table);
    SheetUtils.addBlock(target, settingsListJson());
    const replacement = { ...table, rows: [] };
    SheetUtils.replaceBlock(target, replacement);
    expect(blocks[0]).toBe(replacement);
    SheetUtils.removeBlock(target, 'PAYMENT_TABLE');
    SheetUtils.removeBlock(target, 'missing');
    expect(blocks).toEqual([settingsListJson()]);
  });
});
