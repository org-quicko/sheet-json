import { z } from 'zod';
import { BaseObject } from './BaseObject';
import { Sheet } from './Sheet';

/**
 * Accepts any workbook, like `Workbook`.
 */
export const Workbook = BaseObject.extend({
  '@entity': z.literal('workbook'),
  sheets: z.array(Sheet),
});

/**
 * A workbook as plain JSON.
 */
export type Workbook = z.infer<typeof Workbook>;
