import { z } from 'zod';

export const Item = z.record(
  z.string(),
  z.union([z.string(), z.number(), z.boolean(), z.null(), z.undefined()]),
).refine((item) => Object.keys(item).length === 1, {
  message: 'An item must have exactly one key-value pair',
});

export type Item = z.infer<typeof Item>;
