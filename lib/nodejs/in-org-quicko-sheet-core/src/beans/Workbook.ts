import { z } from "zod";
import { BaseObject } from "./BaseObject";
import { Sheet } from "./Sheet";

/**
 * Schema of a workbook: the root of a sheet-json document.
 *
 * @remarks
 * Use {@link WorkbookUtil} to read and change a workbook.
 */
export const Workbook = BaseObject.extend({
	"@entity": z.literal("workbook"),
	/** The sheets of the workbook. */
	sheets: z.array(Sheet),
});

/** The root of a sheet-json document. It has sheets. */
export type Workbook = z.infer<typeof Workbook>;
