import { JSONValue } from "@org-quicko/core";
import { z } from "zod";

/**
 * Schema of one row of a table. The cell at an index belongs to the header at the same index.
 *
 * @example
 * ```ts
 * import { Row } from "@org-quicko/sheet";
 *
 * // For the header ["order_id", "amount", "is_paid"]
 * const row: Row = ["A-1", 250.5, true];
 * ```
 */
export const Row = z.array(JSONValue);

/** One row of a table, as an array of cells. An empty cell is `null`. */
export type Row = z.infer<typeof Row>;
