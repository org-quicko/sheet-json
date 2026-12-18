import { z } from "zod";
import { BaseObject } from "./BaseObject";
import { Item } from "./Item";

/**
 * Accepts a block of named, one-off values.
 *
 * Extend it for one list: `List.extend({ name: z.literal("summary_list"), items: z.array(SummaryItem) })`.
 */
export const List = BaseObject.extend({
	"@entity": z.literal("list"),
	items: z.array(Item),
});

export type List = z.infer<typeof List>;
