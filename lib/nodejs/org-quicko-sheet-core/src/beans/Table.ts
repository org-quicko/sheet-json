import { z } from 'zod';
import { BaseObject } from './BaseObject';
import { Row } from './Row';

/**
 * Accepts any table block, like `Table`.
 *
 * Extend it for one table, as a generated table class extends `Table`:
 * `Table.extend({ name: z.literal("payment_table"), rows: z.array(PaymentRow) })`.
 */
export const Table = BaseObject.extend({
  '@entity': z.literal('table'),
  header: z.array(z.union([z.string(), z.number()])),
  rows: z.array(Row),
});

/**
 * A table block as plain JSON.
 */
export type Table = z.infer<typeof Table>;
