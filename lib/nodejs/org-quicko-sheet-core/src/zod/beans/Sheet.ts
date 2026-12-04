import { z } from "zod";
import { BaseObject } from "./BaseObject";
import { Block } from "./Block";

/**
 * Accepts any sheet, like `Sheet`.
 *
 * Extend it for one sheet, as a generated sheet class extends `Sheet` and lists its blocks
 * by `name`: `Sheet.extend({ name: z.literal("summary_sheet"),
 * blocks: z.array(z.discriminatedUnion("name", [PaymentTable, SettingsList])) })`.
 */
export const Sheet = BaseObject.extend({
	"@entity": z.literal("sheet"),
	blocks: z.array(Block),
});

/**
 * A sheet as plain JSON.
 */
export type Sheet = z.infer<typeof Sheet>;
