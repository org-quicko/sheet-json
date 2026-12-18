import { ConverterException, DateUtil, JSONValue } from "@org-quicko/core";
import * as XLSX from "xlsx";
import { Block, List, Sheet, Table, Workbook } from "../beans";

/** One line of an XLSX sheet, as an array of raw cell values. */
type Line = JSONValue[];

export class WorkbookConverter {
	static isoFormatRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

	/**
	 * Time zone used to read and print dates. `@org-quicko/core` 2.x defaults
	 * `DateUtil` to UTC, so the zone used by 1.x is passed explicitly.
	 */
	static TIME_ZONE = "Asia/Kolkata";

	/**
	 * Reads a workbook from the bytes of an XLSX file.
	 * @param fileBuffer - The bytes of the XLSX file.
	 * @param name - The name of the workbook. The default is the title of the XLSX file.
	 * @returns The workbook.
	 * @throws ConverterException if the file is not a valid workbook.
	 */
	toWorkbook = (fileBuffer: Buffer, name?: string): Workbook => {
		try {
			const xlsxWorkbook = XLSX.read(fileBuffer, { raw: true });

			return Workbook.parse({
				"@entity": "workbook",
				name: name ?? xlsxWorkbook.Props?.Title ?? "workbook",
				sheets: Object.entries(xlsxWorkbook.Sheets).map(([sheetName, sheet]) => this.parseSheet(sheetName, sheet)),
			});
		} catch (error: unknown) {
			if (error instanceof ConverterException) {
				throw error;
			}
			throw new ConverterException(`Invalid Input Workbook : ${(error as Error)?.message}`, error);
		}
	};

	/**
	 * Converts a workbook to a SheetJS workbook.
	 * @param workbook - The workbook to convert.
	 * @returns The SheetJS workbook.
	 */
	toXlsx = (workbook: Workbook): XLSX.WorkBook => {
		const xlsxWorkbook = XLSX.utils.book_new();
		xlsxWorkbook.Props = {
			Title: workbook.name,
		};
		workbook.sheets.forEach((sheet) => {
			this.addSheetToXLSX(xlsxWorkbook, sheet);
		});

		return xlsxWorkbook;
	};

	private parseSheet = (name: string, sheet: XLSX.WorkSheet): Sheet => {
		try {
			const blocks: Block[] = [];
			const lines: Line[] = XLSX.utils.sheet_to_json(sheet, { raw: true, header: 1, defval: null, blankrows: true });

			// A block is a run of lines that are not empty
			let begin: number | null = null;
			lines.forEach((line, index) => {
				const empty = this.isEmptyLine(line);
				if (!empty && begin == null) {
					begin = index;
				}
				if (empty && begin != null) {
					blocks.push(this.parseBlock(lines, begin, index - 1));
					begin = null;
				}
			});
			if (begin != null) {
				blocks.push(this.parseBlock(lines, begin, lines.length - 1));
			}

			return { "@entity": "sheet", name, blocks };
		} catch (error) {
			if (error instanceof ConverterException) {
				throw error;
			}
			throw new ConverterException(`Invalid Input Sheet : ${(error as Error)?.message}`, error);
		}
	};

	private parseBlock = (lines: Line[], begin: number, end: number): Block => {
		// The first cell of a block is its name
		const name = lines[begin][0] as string;
		if (name.toLowerCase().endsWith("list")) {
			return this.parseListBlock(name, lines, begin, end);
		}
		return this.parseTableBlock(name, lines, begin, end);
	};

	private parseTableBlock = (name: string, lines: Line[], begin: number, end: number): Table => {
		try {
			// The header is the line after the name
			const header = (lines[begin + 1] ?? [])
				.filter((cell): cell is string => typeof cell === "string")
				.map((cell) => cell.trim());

			const rows = lines.slice(begin + 2, end + 1).map((line) =>
				header.map((columnName, index) => {
					const cell = line[index] ?? null;
					return typeof cell === "string" ? this.parseTableText(columnName, cell) : cell;
				}),
			);

			return { "@entity": "table", name, header, rows };
		} catch (error) {
			throw new ConverterException(`Invalid Input Table : ${(error as Error)?.message}`, error);
		}
	};

	private parseTableText = (columnName: string, text: string): JSONValue => {
		const trimmed = text.trim();
		if (columnName.includes("epoch")) {
			return this.parseEpochText(text);
		}
		if (DateUtil.isValidDate(trimmed, "MM/dd/yyyy", WorkbookConverter.TIME_ZONE)) {
			return DateUtil.readDate(trimmed, "MM/dd/yyyy", WorkbookConverter.TIME_ZONE).getTime();
		}
		return text;
	};

	/** Converts an ISO date to epoch milliseconds. Other text stays as it is. */
	private parseEpochText = (text: string): JSONValue => {
		const trimmed = text.trim();
		return WorkbookConverter.isoFormatRegex.test(trimmed) ? new Date(trimmed).getTime() : text;
	};

	private parseListBlock = (name: string, lines: Line[], begin: number, end: number): List => {
		try {
			const items = lines
				.slice(begin + 1, end + 1)
				.filter(([key, value]) => key != null && value != null)
				.map(([key, value]) => {
					const epoch = typeof key === "string" && key.includes("epoch") && typeof value === "string";
					return { [String(key)]: epoch ? this.parseEpochText(value) : value };
				});

			return { "@entity": "list", name, items };
		} catch (error) {
			throw new ConverterException(`Invalid Input List : ${(error as Error)?.message}`, error);
		}
	};

	private isEmptyLine = (line: Line): boolean => line.every((cell) => cell == null);

	private addSheetToXLSX = (xlsxWorkbook: XLSX.WorkBook, sheet: Sheet) => {
		let xlsxSheet = XLSX.utils.aoa_to_sheet([[]]);
		let curr = 0;

		sheet.blocks.forEach((block) => {
			[xlsxSheet, curr] = block["@entity"] === "table" ? this.addTableToSheet(xlsxSheet, curr, block) : this.addListToSheet(xlsxSheet, curr, block);
			// 2 line gap between 2 blocks
			curr += 2;
		});

		// sheet name can't exceed 31 characters
		// get last part of the name after the last period
		let workbookSheetName = sheet.name.split(".").reverse().at(0) ?? `sheet_${xlsxWorkbook.SheetNames.length.toString()}`;

		// trim from start to 31 characters
		workbookSheetName = workbookSheetName.substring(Math.max(0, workbookSheetName.length - 31), workbookSheetName.length);

		XLSX.utils.book_append_sheet(xlsxWorkbook, xlsxSheet, workbookSheetName);

		return xlsxWorkbook;
	};

	private addListToSheet = (sheet: XLSX.WorkSheet, startRow: number, list: List): [XLSX.WorkSheet, number] => {
		let row = startRow;

		XLSX.utils.sheet_add_aoa(sheet, [[list.name]], { origin: { r: row, c: 0 } });

		row += 1;
		list.items.forEach((item) => {
			const [key, value] = Object.entries(item)[0];
			// Epoch values are written as ISO dates
			const cell = key.includes("epoch") && typeof value === "number" ? DateUtil.printDate(DateUtil.fromMillis(value), WorkbookConverter.TIME_ZONE) : value;

			XLSX.utils.sheet_add_aoa(sheet, [[key, cell]], { origin: { r: row, c: 0 } });
			row += 1;
		});

		return [sheet, row];
	};

	private addTableToSheet = (sheet: XLSX.WorkSheet, startRow: number, table: Table): [XLSX.WorkSheet, number] => {
		let row = startRow;
		XLSX.utils.sheet_add_aoa(sheet, [[table.name]], { origin: { r: row, c: 0 } });

		row += 1;
		XLSX.utils.sheet_add_aoa(sheet, [table.header], { origin: { r: row, c: 0 } });
		row += 1;

		table.rows.forEach((data) => {
			const convertedData = data.map((value, index) => {
				// Epoch values are written as ISO dates
				if (table.header[index]?.includes("epoch") && typeof value === "number") {
					return DateUtil.printDate(DateUtil.fromMillis(value), WorkbookConverter.TIME_ZONE, "yyyy-MM-dd'T'HH:mm:ssXXX");
				}
				return value;
			});
			XLSX.utils.sheet_add_aoa(sheet, [convertedData], { origin: { r: row, c: 0 } });
			row += 1;
		});

		return [sheet, row];
	};
}
