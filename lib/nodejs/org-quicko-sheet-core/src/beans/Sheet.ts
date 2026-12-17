import { z } from 'zod';
import { BaseObject } from './BaseObject';
import { Block } from './Block';

/**
 * Accepts any sheet, like `Sheet`.
 */
export const Sheet = BaseObject.extend({
  '@entity': z.literal('sheet'),
  blocks: z.array(Block),
});

/**
 * A sheet as plain JSON.
 */
export type Sheet = z.infer<typeof Sheet>;
