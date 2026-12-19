import { z } from "zod";
import { BaseObject } from "./BaseObject";
import { JSONValue } from "./JSON";

/**
 * Schema of a table: a block of records that have the same columns.
 *
 * @remarks
 * Use {@link TableUtil} to read and change a table. The schema does not compare the length of a
 * row with the length of the header.
 *
 * @example
 * Extend the schema to describe one table:
 * ```ts
 * import { Table } from "@org-quicko/sheet";
 * import { z } from "zod";
 *
 * const OrdersRow = z.tuple([z.string(), z.number()]);
 * const OrdersTable = Table.extend({
 * 	name: z.literal("orders_table"),
 * 	header: z.tuple([z.literal("order_id"), z.literal("amount")]),
 * 	rows: z.array(OrdersRow),
 * });
 * ```
 */
export const Table = BaseObject.extend({
	"@entity": z.literal("table"),
	/** The column names. */
	header: z.array(z.union([z.string(), z.number()])),
	/** The records. Each row is an array that has one cell for each column name. An empty cell is `null`. */
	rows: z.array(z.array(JSONValue)).nullish().transform((rows) => rows ?? []),
});

/** A block of records that have the same columns. */
export type Table = z.infer<typeof Table>;
