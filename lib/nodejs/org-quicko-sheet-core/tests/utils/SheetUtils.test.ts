import { describe, expect, expectTypeOf, it } from 'vitest';
import { type Sheet, SheetUtils } from '../../src';
import {
  PaymentTable,
  paymentTableJson,
  settingsListJson,
  summarySheetJson,
  SummarySheet,
} from '../fixtures';

describe('SheetUtils', () => {
  const sheet = () => SummarySheet.parse(summarySheetJson());

  it('keeps names that differ only in case independent', () => {
    const source = sheet();
    const missing = SheetUtils.getBlock(source, 'PAYMENT_TABLE');
    expectTypeOf(missing).toEqualTypeOf<null>();
    expect(missing).toBeNull();

    const target: Sheet = source;
    const original = target.blocks[0];
    const other = { ...original, name: 'PAYMENT_TABLE' };
    SheetUtils.addBlock(target, other);
    const replacement = { ...other };
    SheetUtils.replaceBlock(target, replacement);
    expect(SheetUtils.getBlock(target, other.name)).toBe(replacement);
    SheetUtils.removeBlock(target, other.name);
    expect(SheetUtils.getBlock(target, original.name)).toBe(original);
    expect(SheetUtils.getBlock(target, other.name)).toBeNull();
  });

  it('gets a block by exact name or index', () => {
    expect(SheetUtils.getBlock(sheet(), 'payment_table')?.name).toBe('payment_table');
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
    SheetUtils.removeBlock(target, 'payment_table');
    SheetUtils.removeBlock(target, 'missing');
    expect(blocks).toEqual([settingsListJson()]);
  });
});
