import { z } from "zod";
import { Metadata, metadataSchema } from "./common";
import { ChildDefinition, defineParent } from "./parent";
import { SheetJson, sheetJsonSchema } from "./sheet";
import { ChildUtils } from "./utils/parent";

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
 * Accepts any workbook. Keys that it does not know are kept.
 */
export const workbookJsonSchema = z.looseObject({
	"@entity": z.literal("workbook"),
	name: z.string(),
	metadata: metadataSchema,
	sheets: z.array(sheetJsonSchema),
});

/**
 * The part of a sheet definition that a workbook needs.
 */
export type SheetChildDefinition = ChildDefinition & { readonly entity: "sheet" };

/**
 * A workbook definition: its zod schema, plus a getter and a setter util for each sheet.
 */
export type WorkbookDefinition<N extends string = string, S extends SheetChildDefinition = SheetChildDefinition> = {
	readonly entity: "workbook";
	readonly name: N;
	readonly schema: z.ZodType<WorkbookJson>;
	parse(json: unknown): WorkbookJson;
	/** Returns a workbook that holds an empty copy of each defined sheet. */
	create(): WorkbookJson;
} & ChildUtils<WorkbookJson, S>;

/**
 * Defines a workbook by its name and its sheets.
 *
 * The result has a zod schema that checks each defined sheet against its own
 * definition and accepts other sheets as they are. It also has a getter and a setter
 * util for each sheet: `getSummarySheet(workbook)` and `setSummarySheet(workbook, sheet)`.
 *
 * @param name - The workbook name, such as `report_workbook`
 * @param sheets - The sheet definitions that the workbook holds
 * @throws `Error` if two sheet names give the same util name
 */
export function defineWorkbook<const N extends string, const S extends readonly SheetChildDefinition[]>(name: N, sheets: S): WorkbookDefinition<N, S[number]> {
	return defineParent("workbook", name, "sheets", sheets, z.array(sheetJsonSchema)) as WorkbookDefinition<N, S[number]>;
}
