import { ConverterException, DateUtil, JSONValue } from "@org-quicko/core";
import * as XLSX from "xlsx";
import { Block, Item, ItemValue, List, Sheet, Table, Workbook } from "../beans";

/** One line of an XLSX sheet, as an array of raw cell values. */
type Line = JSONValue[];

/**
 * Converts a {@link Workbook} from and to XLSX.
 *
 * @remarks
 * Layout of one XLSX tab:
 *
 * - Each sheet is one tab. An empty line separates two blocks.
 * - The first cell of a block is its name. A name that ends with `list` makes a list. All other
 *   names make a table.
 * - Table: the line after the name is the header. The lines after the header are the rows.
 * - List: each line after the name is one item, with the key in the first cell and the value in
 *   the second cell. A value that is an array is written as text with a comma between its values,
 *   and it is read back as text.
 *
 * Dates:
 *
 * - A column or a key with `epoch` in its name holds epoch milliseconds in the workbook and an
 *   ISO date in the XLSX file.
 * - Text in the format `MM/dd/yyyy` in a table becomes epoch milliseconds.
 * - Dates are read and written in the time zone {@link WorkbookConverter.TIME_ZONE}.
 *
 * @example
 * ```ts
 * import { readFileSync } from "node:fs";
 * import { WorkbookConverter } from "@org-quicko/sheet";
 * import * as XLSX from "xlsx";
 *
 * const converter = new WorkbookConverter();
 * const workbook = converter.toWorkbook(readFileSync("sales.xlsx"));
 * XLSX.writeFile(converter.toXlsx(workbook), "copy.xlsx");
 * ```
 */
export class WorkbookConverter {
	/** Matches an ISO 8601 date with a time and a time zone, for example `2024-04-01T10:00:00+05:30`. */
	static isoFormatRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

	/**
	 * Time zone used to read and print dates. `@org-quicko/core` 2.x defaults
	 * `DateUtil` to UTC, so the zone used by 1.x is passed explicitly.
	 */
	static TIME_ZONE = "Asia/Kolkata";

	/**
	 * Reads a workbook from the bytes of an XLSX file.
	 * @param fileBuffer - The bytes of the XLSX file.
	 * @param name - The name of the workbook. The default is the title of the XLSX file, or
	 * `"workbook"` if the file has no title.
	 * @returns The workbook.
	 *
	 * @throws {@link ConverterException}
	 * Thrown when the file is not a valid workbook.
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
	 * Converts a workbook to a SheetJS workbook, which SheetJS can write as an XLSX file.
	 *
	 * @remarks
	 * The tab name is the text after the last period of the sheet name. An XLSX tab name has a
	 * maximum of 31 characters, so only the last 31 characters are used.
	 *
	 * @param workbook - The workbook to convert.
	 * @returns The SheetJS workbook. Its title is the name of the workbook.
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

	/** Reads one XLSX tab as a sheet. Each run of lines that are not empty is one block. */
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

	/** Reads the lines from `begin` to `end` as a list or a table. The name of the block tells which one. */
	private parseBlock = (lines: Line[], begin: number, end: number): Block => {
		// The first cell of a block is its name
		const name = lines[begin][0] as string;
		if (name.toLowerCase().endsWith("list")) {
			return this.parseListBlock(name, lines, begin, end);
		}
		return this.parseTableBlock(name, lines, begin, end);
	};

	/** Reads the lines from `begin` to `end` as a table. A row gets one cell for each column name. */
	private parseTableBlock = (name: string, lines: Line[], begin: number, end: number): Table => {
		try {
			// The header is the line after the name
			const header = (lines[begin + 1] ?? [])
				.filter((cell) => typeof cell === "string" || typeof cell === "number")
				.map((cell) => typeof cell === "string" ? cell.trim() : cell);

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

	/** Converts the text of a table cell to epoch milliseconds if it is a date. Other text stays as it is. */
	private parseTableText = (columnName: string | number, text: string): JSONValue => {
		const trimmed = text.trim();
		if (typeof columnName === "string" && columnName.includes("epoch")) {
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

	/** Reads the lines from `begin` to `end` as a list. A line with no key or no value is ignored. */
	private parseListBlock = (name: string, lines: Line[], begin: number, end: number): List => {
		try {
			const items = lines
				.slice(begin + 1, end + 1)
				.filter(([key, value]) => key != null && value != null)
				.map(([key, value]) => {
					const epoch = typeof key === "string" && key.includes("epoch") && typeof value === "string";
					return { [String(key)]: (epoch ? this.parseEpochText(value) : value) as ItemValue };
				});

			return { "@entity": "list", name, items };
		} catch (error) {
			throw new ConverterException(`Invalid Input List : ${(error as Error)?.message}`, error);
		}
	};

	/** Tells if all cells of a line are empty. */
	private isEmptyLine = (line: Line): boolean => line.every((cell) => cell == null);

	/** Adds a sheet to the SheetJS workbook as one tab, with two empty lines between blocks. */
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

	/**
	 * Writes a list to the tab from the line `startRow`.
	 * @returns The tab and the index of the line after the list.
	 */
	private addListToSheet = (sheet: XLSX.WorkSheet, startRow: number, list: List): [XLSX.WorkSheet, number] => {
		let row = startRow;

		XLSX.utils.sheet_add_aoa(sheet, [[list.name]], { origin: { r: row, c: 0 } });

		row += 1;
		list.items.forEach((item) => {
			const [key, value] = Object.entries(Item.parse(item))[0];
			// Epoch values are written as ISO dates. An array is written as text, with a comma between its values.
			let cell = key.includes("epoch") && typeof value === "number" ? DateUtil.printDate(DateUtil.fromMillis(value), WorkbookConverter.TIME_ZONE) : value;
			if (Array.isArray(cell)) {
				cell = cell.join(", ");
			}

			XLSX.utils.sheet_add_aoa(sheet, [[key, cell]], { origin: { r: row, c: 0 } });
			row += 1;
		});

		return [sheet, row];
	};

	/**
	 * Writes a table to the tab from the line `startRow`.
	 * @returns The tab and the index of the line after the table.
	 */
	private addTableToSheet = (sheet: XLSX.WorkSheet, startRow: number, table: Table): [XLSX.WorkSheet, number] => {
		let row = startRow;
		XLSX.utils.sheet_add_aoa(sheet, [[table.name]], { origin: { r: row, c: 0 } });

		row += 1;
		XLSX.utils.sheet_add_aoa(sheet, [table.header], { origin: { r: row, c: 0 } });
		row += 1;

		// Write the rows together when no cell needs date conversion.
		if (!table.header.some((column) => typeof column === "string" && column.includes("epoch"))) {
			XLSX.utils.sheet_add_aoa(sheet, table.rows, { origin: { r: row, c: 0 } });
			return [sheet, row + table.rows.length];
		}

		table.rows.forEach((data) => {
			const convertedData = data.map((value, index) => {
				// Epoch values are written as ISO dates
				if (typeof table.header[index] === "string" && table.header[index].includes("epoch") && typeof value === "number") {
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
