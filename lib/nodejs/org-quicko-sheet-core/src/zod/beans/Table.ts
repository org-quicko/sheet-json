import { z } from "zod";
import { baseObjectSchema } from "./BaseObject";
import { rowSchema } from "./Row";

/**
 * Accepts any table block, like `Table`.
 *
 * Extend it for one table, as a generated table class extends `Table`:
 * `tableSchema.extend({ name: z.literal("payment_table"), rows: z.array(PaymentRow.schema) })`.
 */
export const tableSchema = baseObjectSchema.extend({
	"@entity": z.literal("table"),
	header: z.array(z.string()),
	rows: z.array(rowSchema),
});

/**
 * A table block as plain JSON.
 */
export type TableJson = z.infer<typeof tableSchema>;
