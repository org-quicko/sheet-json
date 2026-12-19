import { BaseObject as CoreBaseObject } from "@org-quicko/core";
import { z } from "zod";
import { JSONObject } from "./JSON";

/**
 * Schema of the keys that each workbook, sheet and block has.
 *
 * @remarks
 * {@link Workbook}, {@link Sheet}, {@link Table} and {@link List} extend this schema. Each of them
 * sets `@entity` to one literal value.
 */
export const BaseObject = CoreBaseObject.extend({
	/** The kind of the object: `"workbook"`, `"sheet"`, `"table"` or `"list"`. */
	"@entity": z.string(),
	/** The name of the object. The utils find a sheet or a block by this name. */
	name: z.string(),
	/** Data about the object that is not part of its content, for example a pagination key. */
	metadata: JSONObject.nullish(),
});

/** The keys that each workbook, sheet and block has. */
export type BaseObject = z.infer<typeof BaseObject>;
