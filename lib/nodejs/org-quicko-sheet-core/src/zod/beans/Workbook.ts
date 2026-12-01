import { z } from "zod";
import { baseObjectSchema } from "./BaseObject";
import { sheetSchema } from "./Sheet";

/**
 * Accepts any workbook, like `Workbook`.
 *
 * Extend it for one workbook, as a generated workbook class extends `Workbook`:
 * `workbookSchema.extend({ name: z.literal("report_workbook"),
 * sheets: z.array(z.discriminatedUnion("name", [summarySheetSchema])) })`.
 */
export const workbookSchema = baseObjectSchema.extend({
	"@entity": z.literal("workbook"),
	sheets: z.array(sheetSchema),
});

/**
 * A workbook as plain JSON.
 */
export type WorkbookJson = z.infer<typeof workbookSchema>;
