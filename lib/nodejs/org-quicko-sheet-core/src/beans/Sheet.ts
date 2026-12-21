import { z } from "zod";
import { BaseObject } from "./BaseObject";
import { Block } from "./Block";

/**
 * Schema of a sheet: one tab of a workbook.
 * A workbook has one or more sheets, and a sheet has one or more blocks (tables or lists).
 *
 * @remarks
 * Use {@link SheetUtil} to read and change a sheet.
 */
export const Sheet = BaseObject.extend({
	"@entity": z.literal("sheet"),
	/** The blocks of the sheet. */
	blocks: z.array(Block),
});

/** One tab of a workbook. It has blocks. */
export type Sheet = z.infer<typeof Sheet>;
