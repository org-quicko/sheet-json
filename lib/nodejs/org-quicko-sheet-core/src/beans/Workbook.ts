import { z } from "zod";
import { BaseObject } from "./BaseObject";
import { Sheet } from "./Sheet";

/** Accepts the root of a sheet-json document. */
export const Workbook = BaseObject.extend({
	"@entity": z.literal("workbook"),
	sheets: z.array(Sheet),
});

export type Workbook = z.infer<typeof Workbook>;
