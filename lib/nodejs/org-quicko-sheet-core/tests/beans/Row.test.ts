import { describe, expect, it } from 'vitest';
import { Row } from '../../src';

describe('Row', () => {
  it('preserves nested JSON values without a workbook definition', () => {
    const input = [null, 10, { currency: 'INR' }];
    expect(Row.parse(input)).toEqual(input);
  });

  it('rejects the wrong container and non-JSON values', () => {
    expect(Row.safeParse({}).success).toBe(false);
    expect(Row.safeParse([undefined]).success).toBe(false);
  });
});
