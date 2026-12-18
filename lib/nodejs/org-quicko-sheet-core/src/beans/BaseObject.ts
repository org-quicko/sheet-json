import { BaseObject as CoreBaseObject, JSONObject } from "@org-quicko/core";
import { z } from "zod";

/** Accepts the keys that every workbook, sheet and block has. */
export const BaseObject = CoreBaseObject.extend({
	"@entity": z.string(),
	name: z.string(),
	metadata: JSONObject.optional(),
});

export type BaseObject = z.infer<typeof BaseObject>;
