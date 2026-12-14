import { BaseObject as CoreBaseObject } from '@org-quicko/core/beans';
import { z } from 'zod';

/**
 * Accepts the keys that every workbook, sheet and block has, like `BaseObject`.
 */
export const BaseObject = CoreBaseObject.extend({
  id: z.string().nullish(),
  '@entity': z.string(),
  name: z.string(),
  metadata: z.record(z.string(), z.json()).nullish(),
});

/**
 * The keys that every workbook, sheet and block has, as plain JSON.
 */
export type BaseObject = z.infer<typeof BaseObject>;
