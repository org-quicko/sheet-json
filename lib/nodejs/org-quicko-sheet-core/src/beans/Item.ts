import { JSONValue } from "@org-quicko/core";
import { z } from "zod";

/**
 * Schema of one named value of a list. An item is an object with one key.
 *
 * @example
 * ```ts
 * import { Item } from "@org-quicko/sheet";
 *
 * const item: Item = { currency: "INR" };
 * ```
 */
export const Item = z.record(z.string(), JSONValue);

/** One named value of a list, as an object with one key: `{ "currency": "INR" }`. */
export type Item = z.infer<typeof Item>;
