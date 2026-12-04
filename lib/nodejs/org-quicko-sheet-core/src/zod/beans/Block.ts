import { z } from "zod";
import { List } from "./List";
import { Table } from "./Table";

/**
 * Accepts any table or list block, chosen by `@entity`, like `Block`.
 */
export const Block = z.discriminatedUnion("@entity", [Table, List]);

/**
 * A table or list block as plain JSON.
 */
export type Block = z.infer<typeof Block>;
