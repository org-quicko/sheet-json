import { z } from "zod";
import { BaseObject } from "./BaseObject";
import { Block } from "./Block";

/** Accepts one tab of a workbook. The order of its blocks is meaningful. */
export const Sheet = BaseObject.extend({
	"@entity": z.literal("sheet"),
	blocks: z.array(Block),
});

export type Sheet = z.infer<typeof Sheet>;
