import { z } from "zod";

/**
 * A value that JSON can hold.
 */
export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

/**
 * Accepts any JSON value.
 */
export const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() => z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(jsonValueSchema), z.record(z.string(), jsonValueSchema)]));

/**
 * The keys that every workbook, sheet and block has, like `BaseObject`.
 */
export const baseObjectSchema = z.object({
	"@entity": z.string(),
	name: z.string(),
	metadata: z.record(z.string(), jsonValueSchema).optional(),
});
