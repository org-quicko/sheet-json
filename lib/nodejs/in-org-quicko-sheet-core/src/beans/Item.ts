import { z } from "zod";

const IteamValueTypes = z.union([z.string(), z.number(), z.boolean(), z.null()]);

/**
 * Schema of the value of an item: a string, a number, a boolean, `null`, or an
 * array of strings, numbers, booleans and `null`.
 *
 * @remarks
 * `undefined` is not a valid value, because JSON drops a key that has it. Use `null` for an item
 * with no value. An object is not a valid value, and an array cannot contain an object or an array.
 */
export const ItemValue = z.union([IteamValueTypes, z.array(IteamValueTypes)]);

export type ItemValue = z.infer<typeof ItemValue>;

/**
 * Schema of an item: a key-value pair.
 *
 * @example
 * ```ts
 * import { Item } from "@in-org-quicko/sheet-core";
 *
 * const currency: Item = { currency: "INR" };
 * const languages: Item = { languages: ["en", "hi"] };
 *
 * Item.safeParse({ address: { city: "Pune" } }).success; // => false
 * ```
 */
export const Item = z.record(z.string(), ItemValue).refine((item) => Object.keys(item).length === 1, {
	message: "An item must have exactly one key-value pair",
});

/** One named value of a list, as an object with one key: `{ "currency": "INR" }`. */
export type Item = z.infer<typeof Item>;
