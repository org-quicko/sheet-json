import { ConverterException } from "@org-quicko/core/exceptions";
import { DateUtil } from "@org-quicko/core/utils/date";
import * as XLSX from "xlsx";
import type { JSONValue } from '@org-quicko/core/types';
import type { Block } from "../beans/Block";
import { Item } from "../beans/Item";
import type { List } from "../beans/List";
import type { Row } from "../beans/Row";
import type { Sheet } from "../beans/Sheet";
import type { Table } from "../beans/Table";
import type { Workbook } from "../beans/Workbook";

type Line = JSONValue[];

/**
 * Converts a workbook in plain JSON to an XLSX workbook and back.
 */
export class WorkbookConverter {
	static isoFormatRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

	/**
	 * Time zone used to read and print dates.
	 */
	static TIME_ZONE = "Asia/Kolkata";

	/**
	 * Reads an XLSX file into a workbook in plain JSON.
	 * Parse the result with a generated workbook schema to check it.
	 * @param fileBuffer - The XLSX file
	 * @param name - The workbook name. If you do not supply it, the file title is used.
	 * @throws `ConverterException` if the file is not a valid workbook.
	 */
	toWorkbook = (fileBuffer: Buffer | ArrayBuffer | Uint8Array, name?: string): Workbook => {
		try {
			const xlsxWorkbook = XLSX.read(fileBuffer, { raw: true });
			return {
				"@entity": "workbook",
				name: name ?? xlsxWorkbook.Props?.Title ?? "workbook",
				sheets: Object.entries(xlsxWorkbook.Sheets).map(([sheetName, sheet]) => this.parseSheet(sheetName, sheet)),
			};
		} catch (error: unknown) {
			if (error instanceof ConverterException) {
				throw error;
			}
			throw new ConverterException(`Invalid Input Workbook : ${(error as Error)?.message}`);
		}
	};

	/**
	 * Writes a workbook in plain JSON to an XLSX workbook. Write the result with `XLSX.write` or `XLSX.writeFile`.
	 */
	toXlsx = (workbook: Workbook): XLSX.WorkBook => {
		const xlsxWorkbook = XLSX.utils.book_new();
		xlsxWorkbook.Props = { Title: workbook.name };
		workbook.sheets.forEach((sheet) => this.addSheetToXLSX(xlsxWorkbook, sheet));
		return xlsxWorkbook;
	};

	private parseSheet = (name: string, sheet: XLSX.WorkSheet): Sheet => {
		try {
			const lines: Line[] = XLSX.utils.sheet_to_json(sheet, { raw: true, header: 1, defval: null, blankrows: true });
			const blocks: Block[] = [];

			let begin: number | null = null;
			lines.forEach((line, index) => {
				const previousLine = index === 0 ? null : lines[index - 1];
				if (this.isEmptyLine(previousLine) && !this.isEmptyLine(line)) {
					begin = index;
				}
				if (begin !== null && !this.isEmptyLine(previousLine) && this.isEmptyLine(line)) {
					blocks.push(this.parseBlock(lines, begin, index - 1));
					begin = null;
				}
			});
			if (begin !== null) {
				blocks.push(this.parseBlock(lines, begin, lines.length - 1));
			}

			return { "@entity": "sheet", name, blocks };
		} catch (error) {
			if (error instanceof ConverterException) {
				throw error;
			}
			throw new ConverterException(`Invalid Input Sheet : ${(error as Error)?.message}`);
		}
	};

	private parseBlock = (lines: Line[], begin: number, end: number): Block => {
		const name = lines[begin][0];
		if (typeof name !== "string") {
			throw new ConverterException(`Invalid Input Block : the block name "${String(name)}" is not text`);
		}
		return name.toLowerCase().endsWith("list")
			? this.parseListBlock(name, lines, begin, end)
			: this.parseTableBlock(name, lines, begin, end);
	};

	private parseTableBlock = (name: string, lines: Line[], begin: number, end: number): Table => {
		try {
			const headerLine = lines[begin + 1] ?? [];
			const header = headerLine
				.filter((cell) => typeof cell === "string" || typeof cell === "number")
				.map((cell) => typeof cell === "string" ? cell.trim() : cell);
			const rows: Row[] = lines
				.slice(begin + 2, end + 1)
				.map((line) => header.map((column, index) => this.readCell(column, line[index] ?? null)));
			return { "@entity": "table", name, header, rows };
		} catch (error) {
			throw new ConverterException(`Invalid Input Table : ${(error as Error)?.message}`);
		}
	};

	private readCell = (column: string | number, cell: JSONValue): JSONValue => {
		if (typeof cell !== "string") {
			return cell;
		}
		const text = cell.trim();
		if (typeof column === "string" && column.includes("epoch")) {
			return WorkbookConverter.isoFormatRegex.test(text) ? new Date(text).getTime() : cell;
		}
		return DateUtil.isValidDate(text, "MM/dd/yyyy", WorkbookConverter.TIME_ZONE)
			? DateUtil.readDate(text, "MM/dd/yyyy", WorkbookConverter.TIME_ZONE).getTime()
			: cell;
	};

	private parseListBlock = (name: string, lines: Line[], begin: number, end: number): List => {
		try {
			const items = lines
				.slice(begin + 1, end + 1)
				.filter(([key, value]) => key != null && value != null)
				.map(([key, value]) => {
					const itemKey = String(key);
					const isIsoEpoch =
						itemKey.includes("epoch") && typeof value === "string" && WorkbookConverter.isoFormatRegex.test(value.trim());
					return Item.parse({ [itemKey]: isIsoEpoch ? new Date(value).getTime() : value });
				});
			return { "@entity": "list", name, items };
		} catch (error) {
			throw new ConverterException(`Invalid Input List : ${(error as Error)?.message}`);
		}
	};

	private isEmptyLine = (line: Line | null): boolean => line == null || line.every((cell) => cell == null);

	private addSheetToXLSX = (xlsxWorkbook: XLSX.WorkBook, sheet: Sheet): void => {
		const xlsxSheet = XLSX.utils.aoa_to_sheet([[]]);
		let row = 0;
		sheet.blocks.forEach((block) => {
			row = block["@entity"] === "table" ? this.addTableToSheet(xlsxSheet, row, block) : this.addListToSheet(xlsxSheet, row, block);
			// 2 line gap between 2 blocks
			row += 2;
		});

		// An XLSX sheet name has at most 31 characters. Use the part after the last period and keep its last 31 characters.
		const lastPart = sheet.name.split(".").at(-1) || `sheet_${xlsxWorkbook.SheetNames.length}`;
		XLSX.utils.book_append_sheet(xlsxWorkbook, xlsxSheet, lastPart.slice(-31));
	};

	private addListToSheet = (sheet: XLSX.WorkSheet, startRow: number, list: List): number => {
		let row = startRow;
		XLSX.utils.sheet_add_aoa(sheet, [[list.name]], { origin: { r: row, c: 0 } });
		row += 1;
		list.items.forEach((item) => {
			const [[key, value]] = Object.entries(Item.parse(item));
			const cell =
				key.includes("epoch") && typeof value === "number"
					? DateUtil.printDate(DateUtil.fromMillis(value), WorkbookConverter.TIME_ZONE)
					: value;
			XLSX.utils.sheet_add_aoa(sheet, [[key, cell]], { origin: { r: row, c: 0 } });
			row += 1;
		});
		return row;
	};

	private addTableToSheet = (sheet: XLSX.WorkSheet, startRow: number, table: Table): number => {
		let row = startRow;
		XLSX.utils.sheet_add_aoa(sheet, [[table.name]], { origin: { r: row, c: 0 } });
		row += 1;
		XLSX.utils.sheet_add_aoa(sheet, [table.header], { origin: { r: row, c: 0 } });
		row += 1;
		table.rows.forEach((tableRow) => {
			const cells = tableRow.map((value, index) =>
				typeof table.header[index] === "string" && table.header[index].includes("epoch") && typeof value === "number"
					? DateUtil.printDate(DateUtil.fromMillis(value), WorkbookConverter.TIME_ZONE, "yyyy-MM-dd'T'HH:mm:ssXXX")
					: value,
			);
			XLSX.utils.sheet_add_aoa(sheet, [cells], { origin: { r: row, c: 0 } });
			row += 1;
		});
		return row;
	};
}
