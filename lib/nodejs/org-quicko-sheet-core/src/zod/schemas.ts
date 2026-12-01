import { z } from "zod";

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
 * A table block as plain JSON.
 */
export type TableJson = {
	"@entity": "table";
	name: string;
	metadata?: Metadata;
	header: string[];
	rows: Row[];
};

/**
 * A list block as plain JSON. Each item is an object with one key.
 */
export type ListJson = {
	"@entity": "list";
	name: string;
	metadata?: Metadata;
	items: Metadata[];
};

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
 * A workbook as plain JSON.
 */
export type WorkbookJson = {
	"@entity": "workbook";
	name: string;
	metadata?: Metadata;
	sheets: SheetJson[];
};

/**
 * Accepts any JSON value.
 */
export const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() => z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(jsonValueSchema), z.record(z.string(), jsonValueSchema)]));

/**
 * Accepts the optional `metadata` object of a workbook, sheet or block.
 */
export const metadataSchema = z.record(z.string(), jsonValueSchema).optional();

/**
 * Accepts any table block. Keys that it does not know are kept.
 */
export const tableJsonSchema = z.looseObject({
	"@entity": z.literal("table"),
	name: z.string(),
	metadata: metadataSchema,
	header: z.array(z.string()),
	rows: z.array(z.array(jsonValueSchema)),
});

/**
 * Accepts any list block. Keys that it does not know are kept.
 */
export const listJsonSchema = z.looseObject({
	"@entity": z.literal("list"),
	name: z.string(),
	metadata: metadataSchema,
	items: z.array(z.record(z.string(), jsonValueSchema)),
});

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
 * Accepts any workbook. Keys that it does not know are kept.
 */
export const workbookJsonSchema = z.looseObject({
	"@entity": z.literal("workbook"),
	name: z.string(),
	metadata: metadataSchema,
	sheets: z.array(sheetJsonSchema),
});
