import { describe, expect, it } from 'vitest';
import { Item } from '../../src';

describe('Item', () => {
  it('preserves nested JSON values without a workbook definition', () => {
    const input = { currency: 'INR', options: [true, null] };
    expect(Item.parse(input)).toEqual(input);
  });

  it('accepts an unset object property', () => {
    expect(Item.safeParse({ key: undefined }).success).toBe(true);
  });

  it('rejects arrays and function values', () => {
    expect(Item.safeParse([]).success).toBe(false);
    expect(Item.safeParse({ key: () => null }).success).toBe(false);
  });
});
