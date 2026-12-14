import { z } from 'zod';
import { BaseObject } from './BaseObject';
import { Block } from './Block';
import { defineNamedEntities } from './defineNamedEntities';

/**
 * Accepts any sheet, like `Sheet`.
 *
 * Use `defineBlocks` to select schemas for known blocks and keep extra blocks.
 */
export const Sheet = BaseObject.extend({
  '@entity': z.literal('sheet'),
  blocks: z.array(Block),
});

/**
 * A sheet as plain JSON.
 */
export type Sheet = z.infer<typeof Sheet>;

/**
 * Selects schemas by sheet name without regard to case. Extra sheets use the base sheet schema.
 */
export function defineSheets(schemas: Record<string, z.ZodType<Sheet>>) {
  return defineNamedEntities(Sheet, schemas);
}
