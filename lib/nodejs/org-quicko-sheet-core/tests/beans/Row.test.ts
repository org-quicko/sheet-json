import { describe, expect, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { defineRow } from '../../src';
import { PaymentRow } from '../fixtures';

describe('defineRow', () => {
  it('reads a cell by its column name, like a generated row class', () => {
    const row = ['PAY-1', 150, null];

    expect(PaymentRow.getReference(row)).toBe('PAY-1');
    expect(PaymentRow.getAmount(row)).toBe(150);
    expect(PaymentRow.getPaidEpoch(row)).toBeNull();
  });

  it('returns a new row from a setter and leaves the given row as it was', () => {
    const row = ['PAY-1', 150, null];

    const paid = PaymentRow.setPaidEpoch(row, 1764547200000);

    expect(PaymentRow.getPaidEpoch(paid)).toBe(1764547200000);
    expect(row).toEqual(['PAY-1', 150, null]);
  });

  it('sets a cell past the end of a short row', () => {
    expect(PaymentRow.setPaidEpoch(['PAY-1'], 1)).toEqual(['PAY-1', null, 1]);
  });

  it('builds a row in header order, with null for a column that has no value', () => {
    expect(PaymentRow.create({ amount: 40, reference: 'PAY-3' })).toEqual(['PAY-3', 40, null]);
    expect(PaymentRow.header).toEqual(['reference', 'amount', 'paid_epoch']);
  });

  it('has a schema that rejects a cell of the wrong type and names its position', () => {
    const result = PaymentRow.schema.safeParse(['PAY-1', 'free', null]);

    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual([1]);
  });

  it('has a schema that accepts cells after the defined columns', () => {
    expect(PaymentRow.schema.safeParse(['PAY-1', 150, null, 'note']).success).toBe(true);
  });

  it('refuses a column name that looks like an array index, because its order is not kept', () => {
    expect(() => defineRow({ label: z.string(), 2024: z.number() })).toThrow(/2024/);
  });

  it('keeps a numeric column at its explicit position', () => {
    const row = defineRow({ label: z.string(), 2024: z.number() }, 'report_table', [
      'label',
      '2024',
    ]);
    const parsed = row.schema.parse(['Revenue', 150]);

    expect(row.getLabel(parsed)).toBe('Revenue');
    expect(row.get2024(parsed)).toBe(150);
    expect(row.create({ label: 'Revenue', 2024: 150 })).toEqual(parsed);
  });

  it('rejects columns that would overwrite the same getter', () => {
    expect(() => defineRow({ plan_id: z.string(), 'plan-id': z.number() })).toThrow(
      /PlanId.*plan_id.*plan-id/,
    );
  });

  it('types each getter and setter from its column schema', () => {
    expectTypeOf(PaymentRow.getPaidEpoch).returns.toEqualTypeOf<number | null>();
    expectTypeOf(PaymentRow.setAmount).parameter(1).toEqualTypeOf<number | null>();
    // @ts-expect-error a column that the row does not define has no getter
    expect(PaymentRow.getStatus).toBeUndefined();
  });
});
