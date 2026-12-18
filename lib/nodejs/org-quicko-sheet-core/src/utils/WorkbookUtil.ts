import * as XLSX from "xlsx";
import { WorkbookConverter } from "../converters/WorkbookConverter";
import { Workbook } from "../beans";

/** Functions to read and change the sheets of a workbook, and to convert it from and to XLSX. */
export class WorkbookUtil {
	/**
	 * Creates a workbook with no sheets.
	 * @param name - The name of the workbook.
	 * @returns The new workbook.
	 */
	static create(name: string): Workbook {
		return { "@entity": "workbook", name, sheets: [] };
	}

	/**
	 * Gets all sheets of the workbook.
	 * @param workbook - The workbook to read.
	 * @returns The sheets.
	 */
	static getSheets<W extends Workbook>(workbook: W): W["sheets"] {
		return workbook.sheets;
	}

	/**
	 * Gets a sheet by its index.
	 * @param workbook - The workbook to read.
	 * @param index - The index of the sheet.
	 * @returns The sheet.
	 * @throws RangeError if the index is out of bounds.
	 */
	static getSheet<W extends Workbook>(workbook: W, index: number): W["sheets"][number];

	/**
	 * Gets a sheet by its name.
	 * @param workbook - The workbook to read.
	 * @param name - The name of the sheet. Case is ignored.
	 * @returns The sheet, or null if the workbook does not have it.
	 */
	static getSheet<W extends Workbook>(workbook: W, name: string): W["sheets"][number] | null;

	static getSheet(workbook: Workbook, indexOrName: number | string): Workbook["sheets"][number] | null {
		if (typeof indexOrName === "string") {
			return workbook.sheets[WorkbookUtil.indexOf(workbook, indexOrName)] ?? null;
		}
		if (!(indexOrName >= 0 && indexOrName < workbook.sheets.length)) {
			throw new RangeError(`Index out of bounds: ${indexOrName}`);
		}
		return workbook.sheets[indexOrName];
	}

	/**
	 * Adds a sheet to the end of the workbook.
	 * @param workbook - The workbook to change.
	 * @param sheet - The sheet to add.
	 */
	static addSheet<W extends Workbook>(workbook: W, sheet: W["sheets"][number]): void {
		workbook.sheets.push(sheet);
	}

	/**
	 * Replaces the sheet that has the same name. Does nothing if the workbook does not have it.
	 * @param workbook - The workbook to change.
	 * @param sheet - The new sheet.
	 */
	static replaceSheet<W extends Workbook>(workbook: W, sheet: W["sheets"][number]): void {
		const index = WorkbookUtil.indexOf(workbook, sheet.name);
		if (index !== -1) {
			workbook.sheets[index] = sheet;
		}
	}

	/**
	 * Removes the sheet with the given name.
	 * @param workbook - The workbook to change.
	 * @param name - The name of the sheet. Case is ignored.
	 * @throws RangeError if the workbook does not have the sheet.
	 */
	static removeSheet(workbook: Workbook, name: string): void {
		const index = WorkbookUtil.indexOf(workbook, name);
		if (index === -1) {
			throw new RangeError(`Sheet with name '${name}' not found`);
		}
		workbook.sheets.splice(index, 1);
	}

	/**
	 * Reads a workbook from the bytes of an XLSX file.
	 * @param buffer - The bytes of the XLSX file.
	 * @param name - The name of the workbook. The default is the title of the XLSX file.
	 * @returns The workbook.
	 * @throws ConverterException if the file is not a valid workbook.
	 */
	static fromXlsx(buffer: Buffer, name?: string): Workbook {
		return new WorkbookConverter().toWorkbook(buffer, name);
	}

	/**
	 * Converts a workbook to a SheetJS workbook, which SheetJS can write as an XLSX file.
	 * @param workbook - The workbook to convert.
	 * @returns The SheetJS workbook.
	 */
	static toXlsx(workbook: Workbook): XLSX.WorkBook {
		return new WorkbookConverter().toXlsx(workbook);
	}

	private static indexOf(workbook: Workbook, name: string): number {
		return workbook.sheets.findIndex((sheet) => sheet.name.toLowerCase() === name.toLowerCase());
	}
}
