import { z } from "zod";
import { BaseObject } from "./BaseObject";
import { Sheet } from "./Sheet";

/**
 * Schema of a workbook: the root of a sheet-json document.
 *
 * @remarks
 * Use {@link WorkbookUtil} to read and change a workbook.
 *
 * @example
 * Validate JSON from an unknown source:
 * ```ts
 * import { Workbook } from "@in-org-quicko/sheet-core";
 *
 * const result = Workbook.safeParse(JSON.parse(text));
 * if (result.success) {
 * 	console.log(result.data.sheets.length);
 * } else {
 * 	console.error(result.error.issues);
 * }
 * ```
 */
export const Workbook = BaseObject.extend({
	"@entity": z.literal("workbook"),
	/** The sheets of the workbook. The XLSX converter makes one tab for each sheet, in this order. */
	sheets: z.array(Sheet),
});

/** The root of a sheet-json document. It has sheets. */
export type Workbook = z.infer<typeof Workbook>;
