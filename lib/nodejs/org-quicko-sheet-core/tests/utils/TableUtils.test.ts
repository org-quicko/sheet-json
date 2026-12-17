import { describe, expect, it } from 'vitest';
import { TableUtils } from '../../src';
import { PaymentRow, paymentTableJson, PaymentTable } from '../fixtures';

describe('TableUtils', () => {
  const table = () => PaymentTable.parse(paymentTableJson());
  const extra = PaymentRow.parse(['PAY-3', 10, null]);

  it('changes rows in place and keeps their order', () => {
    const target = table();
    const rows = target.rows;
    const first = TableUtils.getRow(target, 0);
    TableUtils.addRow(target, extra);
    TableUtils.addRows(target, [first, extra]);
    TableUtils.popRow(target);
    TableUtils.replaceRow(target, 1, first);
    TableUtils.removeRow(target, 0);
    expect(rows).toEqual([first, extra, first]);
    expect(target.rows).toBe(rows);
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
