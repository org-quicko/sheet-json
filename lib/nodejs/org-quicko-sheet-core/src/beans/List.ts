import { z } from 'zod';
import { BaseObject } from './BaseObject';
import { Item } from './Item';

/**
 * Accepts any list block, like `List`.
 *
 * Extend it for one list, as a generated list class extends `List`:
 * `List.extend({ name: z.literal("settings_list"), items: z.array(SettingsItem.schema) })`.
 */
export const List = BaseObject.extend({
  '@entity': z.literal('list'),
  items: z.array(Item),
});

/**
 * A list block as plain JSON.
 */
export type List = z.infer<typeof List>;
