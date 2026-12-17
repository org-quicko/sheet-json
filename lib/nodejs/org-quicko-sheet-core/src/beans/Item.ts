import { z } from 'zod';

export const Item = z.record(
  z.string(),
  z.union([z.string(), z.number(), z.boolean(), z.null(), z.undefined()]),
);

export type Item = z.infer<typeof Item>;
