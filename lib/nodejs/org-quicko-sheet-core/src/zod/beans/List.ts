import { z } from "zod";
import { baseObjectSchema } from "./BaseObject";
import { itemSchema } from "./Item";

/**
 * Accepts any list block, like `List`.
 *
 * Extend it for one list, as a generated list class extends `List`:
 * `listSchema.extend({ name: z.literal("settings_list"), items: z.array(SettingsItem.schema) })`.
 */
export const listSchema = baseObjectSchema.extend({
	"@entity": z.literal("list"),
	items: z.array(itemSchema),
});

/**
 * A list block as plain JSON.
 */
export type ListJson = z.infer<typeof listSchema>;
