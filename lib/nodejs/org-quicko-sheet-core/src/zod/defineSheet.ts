import { z } from "zod";
import { ChildAccessors, ChildDefinition, defineParent } from "./defineParent";
import { SheetJson } from "./WorkbookJson";
import { blockJsonSchema } from "./workbookJsonSchema";

/**
 * The part of a table or list definition that a sheet needs.
 */
export type BlockDefinition = ChildDefinition & { readonly entity: "table" | "list" };

/**
 * A sheet definition: its zod schema, plus a getter and a setter for each block.
 */
export type SheetDefinition<N extends string = string, B extends BlockDefinition = BlockDefinition> = {
	readonly entity: "sheet";
	readonly name: N;
	readonly schema: z.ZodType<SheetJson>;
	parse(json: unknown): SheetJson;
	/** Returns a sheet that holds an empty copy of each defined block. */
	create(): SheetJson;
} & ChildAccessors<SheetJson, B>;

/**
 * Defines a sheet by its name and its blocks.
 *
 * The result has a zod schema that checks each defined block against its own
 * definition and accepts other blocks as they are. It also has a getter and a setter
 * for each block: `getPaymentTable(sheet)` and `setPaymentTable(sheet, table)`, the same
 * getter names as the generated sheet class. Names match without regard to case.
 *
 * @param name - The sheet name, such as `summary_sheet`
 * @param blocks - The table and list definitions that the sheet holds
 * @throws `Error` if two block names give the same accessor name
 */
export function defineSheet<const N extends string, const B extends readonly BlockDefinition[]>(name: N, blocks: B): SheetDefinition<N, B[number]> {
	return defineParent("sheet", name, "blocks", blocks, z.array(blockJsonSchema)) as SheetDefinition<N, B[number]>;
}
