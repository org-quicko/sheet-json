import { z } from "zod";
import { isSameName } from "./utils/name";

/**
 * A value that JSON can hold.
 */
export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

/**
 * One table row. Each value belongs to the header column at the same index.
 */
export type Row = JsonValue[];

/**
 * User-defined annotations on a workbook, sheet or block.
 */
export type Metadata = { [key: string]: JsonValue };

/**
 * Column or item names mapped to the zod schema of their values.
 */
export type Fields = Record<string, z.ZodType>;

/**
 * Accepts any JSON value.
 */
export const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() => z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(jsonValueSchema), z.record(z.string(), jsonValueSchema)]));

/**
 * Accepts the optional `metadata` object of a workbook, sheet or block.
 */
export const metadataSchema = z.record(z.string(), jsonValueSchema).optional();

/**
 * Accepts a name that matches the given name without regard to case.
 * @param name - The expected name, such as `payment_table`
 */
export const nameSchema = (name: string) => z.string().refine((value) => isSameName(value, name), { message: `Expected the name "${name}"` });

/**
 * Adds the issues of a child's parse result to its parent, under the child's path.
 * @param ctx - The refinement context of the parent
 * @param error - The error from the child's `safeParse`
 * @param path - The path of the child, relative to the refined value
 */
export const addChildIssues = (ctx: z.RefinementCtx, error: z.ZodError, path: PropertyKey[]): void => {
	error.issues.forEach((issue) => ctx.addIssue({ code: "custom", message: issue.message, path: [...path, ...issue.path] }));
};
