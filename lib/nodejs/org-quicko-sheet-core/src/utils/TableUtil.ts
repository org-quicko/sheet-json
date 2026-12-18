import { JSONValue } from "@org-quicko/core";
import { Table } from "../beans";

/**
 * Functions to read and change the header and the rows of a {@link Table}.
 *
 * @remarks
 * The functions change the table that you give. They do not make a copy.
 *
 * @example
 * ```ts
 * import { TableUtil } from "@org-quicko/sheet";
 *
 * const table = TableUtil.create("orders_table");
 * TableUtil.setHeader(table, ["order_id", "amount"]);
 * TableUtil.addRow(table, ["A-1", 250.5]);
 *
 * TableUtil.getRow(table, 0); // => ["A-1", 250.5]
 * TableUtil.getColumns(table); // => [["order_id", "A-1"], ["amount", 250.5]]
 * ```
 */
export class TableUtil {
	/**
	 * Creates a table with an empty header and no rows.
	 * @param name - The name of the table.
	 * @returns The new table.
	 */
	static create(name: string): Table {
		return { "@entity": "table", name, header: [], rows: [] };
	}

	/**
	 * Gets the header of the table.
	 * @param table - The table to read.
	 * @returns The column names.
	 */
	static getHeader<T extends Table>(table: T): T["header"] {
		return table.header;
	}

	/**
	 * Sets the header of the table.
	 * @param table - The table to change.
	 * @param header - The column names.
	 */
	static setHeader<T extends Table>(table: T, header: T["header"]): void {
		table.header = header;
	}

	/**
	 * Gets all rows of the table.
	 * @param table - The table to read.
	 * @returns The rows.
	 */
	static getRows<T extends Table>(table: T): T["rows"] {
		return table.rows;
	}

	/**
	 * Gets a copy of a row, so a change to the copy does not change the table.
	 * @param table - The table to read.
	 * @param index - The index of the row.
	 * @returns A copy of the row.
	 *
	 * @throws {@link RangeError}
	 * Thrown when the index is out of bounds.
	 */
	static getRow<T extends Table>(table: T, index: number): T["rows"][number] {
		TableUtil.assertRow(table, index);
		return [...table.rows[index]];
	}

	/**
	 * Adds a row to the end of the table.
	 * @param table - The table to change.
	 * @param row - The row to add.
	 */
	static addRow<T extends Table>(table: T, row: T["rows"][number]): void {
		table.rows.push(row);
	}

	/**
	 * Adds rows to the end of the table.
	 * @param table - The table to change.
	 * @param rows - The rows to add.
	 */
	static addRows<T extends Table>(table: T, rows: T["rows"]): void {
		table.rows.push(...rows);
	}

	/**
	 * Removes the last row of the table. Does nothing if the table has no rows.
	 * @param table - The table to change.
	 */
	static popRow(table: Table): void {
		table.rows.pop();
	}

	/**
	 * Replaces the row at an index. Does not check that the index is in bounds.
	 * @param table - The table to change.
	 * @param index - The index of the row.
	 * @param row - The new row.
	 */
	static replaceRow<T extends Table>(table: T, index: number, row: T["rows"][number]): void {
		table.rows.splice(index, 1, row);
	}

	/**
	 * Removes the row at an index.
	 * @param table - The table to change.
	 * @param index - The index of the row.
	 *
	 * @throws {@link RangeError}
	 * Thrown when the index is out of bounds.
	 */
	static removeRow(table: Table, index: number): void {
		TableUtil.assertRow(table, index);
		table.rows.splice(index, 1);
	}

	/**
	 * Gets all columns of the table.
	 * @param table - The table to read.
	 * @returns One array for each column. The first value is the column name. The cells of the rows follow.
	 * A row that has no cell for the column gives null.
	 */
	static getColumns(table: Table): JSONValue[][] {
		return table.header.map((columnName, index) => [columnName, ...table.rows.map((row) => row[index] ?? null)]);
	}

	/** Throws a RangeError if the table has no row at the index. */
	private static assertRow(table: Table, index: number): void {
		if (!(index >= 0 && index < table.rows.length)) {
			throw new RangeError(`Index out of bounds: ${index}`);
		}
	}
}
