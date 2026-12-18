import { z } from "zod";

/**
 * Schema of the value of an item: a string, a number, a boolean, `null` or `undefined`.
 *
 * @remarks
 * An object or an array is not a valid value. Use a table, or more items, for data with a structure.
 */
export const ItemValue = z.union([z.string(), z.number(), z.boolean(), z.null(), z.undefined()]);

/** The value of an item: a string, a number, a boolean, `null` or `undefined`. */
export type ItemValue = z.infer<typeof ItemValue>;

/**
 * Schema of one named value of a list. An item is one key with one primitive value.
 *
 * @example
 * ```ts
 * import { Item } from "@org-quicko/sheet";
 *
 * const item: Item = { currency: "INR" };
 *
 * Item.safeParse({ address: { city: "Pune" } }).success; // => false
 * ```
 */
export const Item = z.record(z.string(), ItemValue).refine((item) => Object.keys(item).length === 1, {
	message: "An item must have exactly one key-value pair",
});

/** One named value of a list, as an object with one key: `{ "currency": "INR" }`. */
export type Item = z.infer<typeof Item>;
