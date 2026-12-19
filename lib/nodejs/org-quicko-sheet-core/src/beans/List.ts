import { z } from "zod";
import { BaseObject } from "./BaseObject";
import { Item } from "./Item";

/**
 * Schema of a list: a block of named values that occur one time each.
 *
 * @remarks
 * Use {@link ListUtil} to read and change a list.
 *
 * @example
 * Extend the schema to describe one list:
 * ```ts
 * import { List } from "@org-quicko/sheet";
 * import { z } from "zod";
 *
 * const SummaryList = List.extend({
 * 	name: z.literal("summary_list"),
 * 	items: z.array(z.union([z.strictObject({ total: z.number() }), z.strictObject({ currency: z.string() })])),
 * });
 * ```
 */
export const List = BaseObject.extend({
	"@entity": z.literal("list"),
	/** The items of the list, in their order. */
	items: z.array(Item),
});

/** A block of named values that occur one time each. */
export type List = z.infer<typeof List>;
