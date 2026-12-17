import { z } from 'zod';

/** A list item has one string key and a primitive value or undefined. */
export const Item = z
  .record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null(), z.undefined()]))
  .refine((item) => Object.keys(item).length === 1, 'A list item must have exactly one key.');

export type Item = z.infer<typeof Item>;
