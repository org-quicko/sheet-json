import { z } from "zod";
import { listSchema } from "./List";
import { tableSchema } from "./Table";

/**
 * Accepts any table or list block, chosen by `@entity`, like `Block`.
 */
export const blockSchema = z.discriminatedUnion("@entity", [tableSchema, listSchema]);

/**
 * A table or list block as plain JSON.
 */
export type BlockJson = z.infer<typeof blockSchema>;
