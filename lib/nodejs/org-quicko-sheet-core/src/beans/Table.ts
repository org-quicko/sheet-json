import { z } from "zod";
import { BaseObject } from "./BaseObject";
import { Row } from "./Row";

/**
 * Accepts a block of repeating records: column names in `header`, one array of cells per row.
 *
 * Extend it for one table: `Table.extend({ name: z.literal("orders_table"), rows: z.array(OrdersRow) })`.
 */
export const Table = BaseObject.extend({
	"@entity": z.literal("table"),
	header: z.array(z.string()),
	rows: z.array(Row),
});

export type Table = z.infer<typeof Table>;
