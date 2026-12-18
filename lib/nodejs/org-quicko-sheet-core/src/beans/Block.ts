import { z } from "zod";
import { List } from "./List";
import { Table } from "./Table";

/** Accepts a table or a list. `@entity` tells which one it is. */
export const Block = z.discriminatedUnion("@entity", [Table, List]);

export type Block = z.infer<typeof Block>;
