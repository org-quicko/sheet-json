import { z } from "zod";
import { Metadata, metadataSchema } from "./common";
import { ListJson, listJsonSchema } from "./list";
import { ChildDefinition, defineParent } from "./parent";
import { TableJson, tableJsonSchema } from "./table";
import { ChildUtils } from "./utils/parent";

/**
 * A table or list block as plain JSON.
 */
export type BlockJson = TableJson | ListJson;

/**
 * A sheet as plain JSON.
 */
export type SheetJson = {
	"@entity": "sheet";
	name: string;
	metadata?: Metadata;
	blocks: BlockJson[];
};

/**
 * Accepts any table or list block, chosen by `@entity`.
 */
export const blockJsonSchema = z.discriminatedUnion("@entity", [tableJsonSchema, listJsonSchema]);

/**
 * Accepts any sheet. Keys that it does not know are kept.
 */
export const sheetJsonSchema = z.looseObject({
	"@entity": z.literal("sheet"),
	name: z.string(),
	metadata: metadataSchema,
	blocks: z.array(blockJsonSchema),
});

/**
 * The part of a table or list definition that a sheet needs.
 */
export type BlockDefinition = ChildDefinition & { readonly entity: "table" | "list" };

/**
 * A sheet definition: its zod schema, plus a getter and a setter util for each block.
 */
export type SheetDefinition<N extends string = string, B extends BlockDefinition = BlockDefinition> = {
	readonly entity: "sheet";
	readonly name: N;
	readonly schema: z.ZodType<SheetJson>;
	parse(json: unknown): SheetJson;
	/** Returns a sheet that holds an empty copy of each defined block. */
	create(): SheetJson;
} & ChildUtils<SheetJson, B>;

/**
 * Defines a sheet by its name and its blocks.
 *
 * The result has a zod schema that checks each defined block against its own
 * definition and accepts other blocks as they are. It also has a getter and a setter
 * util for each block: `getPaymentTable(sheet)` and `setPaymentTable(sheet, table)`, the
 * same getter names as the generated sheet class. Names match without regard to case.
 *
 * @param name - The sheet name, such as `summary_sheet`
 * @param blocks - The table and list definitions that the sheet holds
 * @throws `Error` if two block names give the same util name
 */
export function defineSheet<const N extends string, const B extends readonly BlockDefinition[]>(name: N, blocks: B): SheetDefinition<N, B[number]> {
	return defineParent("sheet", name, "blocks", blocks, z.array(blockJsonSchema)) as SheetDefinition<N, B[number]>;
}
