import { z } from "zod";
import { baseObjectSchema } from "./BaseObject";
import { blockSchema } from "./Block";

/**
 * Accepts any sheet, like `Sheet`.
 *
 * Extend it for one sheet, as a generated sheet class extends `Sheet` and lists its blocks
 * by `name`: `sheetSchema.extend({ name: z.literal("summary_sheet"),
 * blocks: z.array(z.discriminatedUnion("name", [paymentTableSchema, settingsListSchema])) })`.
 */
export const sheetSchema = baseObjectSchema.extend({
	"@entity": z.literal("sheet"),
	blocks: z.array(blockSchema),
});

/**
 * A sheet as plain JSON.
 */
export type SheetJson = z.infer<typeof sheetSchema>;
