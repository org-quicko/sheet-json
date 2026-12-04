import { BaseObject as CoreBaseObject, JSONObject } from "@org-quicko/core/zod";
import { z } from "zod";

/**
 * Accepts the keys that every workbook, sheet and block has, like `BaseObject`.
 */
export const BaseObject = CoreBaseObject.extend({
	"@entity": z.string(),
	name: z.string(),
	metadata: JSONObject.optional(),
});

/**
 * The keys that every workbook, sheet and block has, as plain JSON.
 */
export type BaseObject = z.infer<typeof BaseObject>;
