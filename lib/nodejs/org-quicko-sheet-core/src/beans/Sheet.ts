import { z } from "zod";
import { BaseObject } from "./BaseObject";
import { Block } from "./Block";

/**
 * Schema of a sheet: one tab of a workbook.
 *
 * @remarks
 * Use {@link SheetUtil} to read and change a sheet.
 */
export const Sheet = BaseObject.extend({
	"@entity": z.literal("sheet"),
	/** The tables and lists of the sheet. The XLSX converter writes them from top to bottom in this order. */
	blocks: z.array(Block),
});

/** One tab of a workbook. It has tables and lists. */
export type Sheet = z.infer<typeof Sheet>;
