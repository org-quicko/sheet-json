import { z } from "zod";
import { BaseObject } from "./BaseObject";
import { Sheet } from "./Sheet";

/**
 * Accepts any workbook, like `Workbook`.
 *
 * Extend it for one workbook, as a generated workbook class extends `Workbook`:
 * `Workbook.extend({ name: z.literal("report_workbook"),
 * sheets: z.array(z.discriminatedUnion("name", [SummarySheet])) })`.
 */
export const Workbook = BaseObject.extend({
	"@entity": z.literal("workbook"),
	sheets: z.array(Sheet),
});

/**
 * A workbook as plain JSON.
 */
export type Workbook = z.infer<typeof Workbook>;
