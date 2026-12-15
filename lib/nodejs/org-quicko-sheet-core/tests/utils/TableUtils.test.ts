import { describe, expect, it } from 'vitest';
import { TableUtils } from '../../src';
import { PaymentRowUtil, paymentTableJson, PaymentTable } from '../fixtures';

describe('TableUtils', () => {
  const table = () => PaymentTable.parse(paymentTableJson());
  const extra = PaymentRowUtil.create({ reference: 'PAY-3', amount: 10 });

  it('reads rows like Table', () => {
    expect(TableUtils.getHeader(table())).toEqual(['reference', 'amount', 'paid_epoch']);
    expect(TableUtils.length(table())).toBe(2);
    expect(PaymentRowUtil.getReference(TableUtils.getRow(table(), 1))).toBe('PAY-2');
  });

  it('adds, replaces, pops and removes rows without changing the given table', () => {
    const original = table();

    expect(TableUtils.length(TableUtils.addRow(original, extra))).toBe(3);
    expect(TableUtils.length(TableUtils.addRows(original, [extra, extra]))).toBe(4);
    expect(
      PaymentRowUtil.getReference(TableUtils.getRow(TableUtils.replaceRow(original, 0, extra), 0)),
    ).toBe('PAY-3');
    expect(TableUtils.getRows(TableUtils.popRow(original))).toEqual([['PAY-1', 150, null]]);
    expect(PaymentRowUtil.getReference(TableUtils.getRow(TableUtils.removeRow(original, 0), 0))).toBe(
      'PAY-2',
    );
    expect(original).toEqual(table());
  });

  it('throws for a row index past the end, like Table', () => {
    expect(() => TableUtils.getRow(table(), 2)).toThrow(RangeError);
    expect(() => TableUtils.replaceRow(table(), 2, extra)).toThrow(RangeError);
    expect(() => TableUtils.removeRow(table(), -1)).toThrow(RangeError);
  });

  it('gives each column as its header name followed by its values, like Table.getColumns', () => {
    expect(TableUtils.getColumns(table())[1]).toEqual(['amount', 150, 90]);
  });
});
