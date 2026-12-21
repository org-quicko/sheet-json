import { z } from "zod";
import { List } from "./List";
import { Table } from "./Table";

/**
 * Schema of a block of a sheet. A block is a {@link Table} or a {@link List}.
 *
 * @remarks
 * `@entity` is the discriminator. Compare it with `"table"` or `"list"` to narrow the type.
 *
 * @example
 * ```ts
 * import { Block } from "@in-org-quicko/sheet-core";
 *
 * function size(block: Block): number {
 * 	return block["@entity"] === "table" ? block.rows.length : block.items.length;
 * }
 * ```
 */
export const Block = z.discriminatedUnion("@entity", [Table, List]);

/** A block of a sheet: a {@link Table} or a {@link List}. */
export type Block = z.infer<typeof Block>;
