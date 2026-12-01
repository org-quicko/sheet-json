import { z } from "zod";
import { ChildAccessors, ChildDefinition, defineParent } from "./defineParent";
import { WorkbookJson } from "./WorkbookJson";
import { sheetJsonSchema } from "./workbookJsonSchema";

/**
 * The part of a sheet definition that a workbook needs.
 */
export type SheetChildDefinition = ChildDefinition & { readonly entity: "sheet" };

/**
 * A workbook definition: its zod schema, plus a getter and a setter for each sheet.
 */
export type WorkbookDefinition<N extends string = string, S extends SheetChildDefinition = SheetChildDefinition> = {
	readonly entity: "workbook";
	readonly name: N;
	readonly schema: z.ZodType<WorkbookJson>;
	parse(json: unknown): WorkbookJson;
	/** Returns a workbook that holds an empty copy of each defined sheet. */
	create(): WorkbookJson;
} & ChildAccessors<WorkbookJson, S>;

/**
 * Defines a workbook by its name and its sheets.
 *
 * The result has a zod schema that checks each defined sheet against its own
 * definition and accepts other sheets as they are. It also has a getter and a setter
 * for each sheet: `getSummarySheet(workbook)` and `setSummarySheet(workbook, sheet)`.
 *
 * @param name - The workbook name, such as `report_workbook`
 * @param sheets - The sheet definitions that the workbook holds
 * @throws `Error` if two sheet names give the same accessor name
 */
export function defineWorkbook<const N extends string, const S extends readonly SheetChildDefinition[]>(name: N, sheets: S): WorkbookDefinition<N, S[number]> {
	return defineParent("workbook", name, "sheets", sheets, z.array(sheetJsonSchema)) as WorkbookDefinition<N, S[number]>;
}
