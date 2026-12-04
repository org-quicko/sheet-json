import type { JSONValue } from "@org-quicko/core/zod";
import type { Row } from "../beans/Row";
import type { Table } from "../beans/Table";

const checkIndex = (table: Table, index: number): void => {
	if (!Number.isInteger(index) || index < 0 || index >= table.rows.length) {
		throw new RangeError(`Index out of bounds: ${index}`);
	}
};

/**
 * The methods of `Table`, for a table in plain JSON.
 * No method changes the table it gets. A method that changes data returns a new table.
 */
export const TableUtils = {
	getHeader(table: Table): string[] {
		return table.header;
	},

	getRows(table: Table): Row[] {
		return table.rows;
	},

	/**
	 * @throws `RangeError` if the index is out of bounds.
	 */
	getRow(table: Table, index: number): Row {
		checkIndex(table, index);
		return table.rows[index];
	},

	addRow<T extends Table>(table: T, row: Row): T {
		return { ...table, rows: [...table.rows, row] };
	},

	addRows<T extends Table>(table: T, rows: Row[]): T {
		return { ...table, rows: [...table.rows, ...rows] };
	},

	/**
	 * Removes the last row.
	 */
	popRow<T extends Table>(table: T): T {
		return { ...table, rows: table.rows.slice(0, -1) };
	},

	/**
	 * @throws `RangeError` if the index is out of bounds.
	 */
	replaceRow<T extends Table>(table: T, index: number, row: Row): T {
		checkIndex(table, index);
		return { ...table, rows: table.rows.map((currentRow, rowIndex) => (rowIndex === index ? row : currentRow)) };
	},

	/**
	 * @throws `RangeError` if the index is out of bounds.
	 */
	removeRow<T extends Table>(table: T, index: number): T {
		checkIndex(table, index);
		return { ...table, rows: table.rows.filter((_, rowIndex) => rowIndex !== index) };
	},

	/**
	 * Returns each column as its header name followed by its values, like `Table.getColumns`.
	 */
	getColumns(table: Table): JSONValue[][] {
		return table.header.map((column, columnIndex) => [column, ...table.rows.map((row) => row[columnIndex] ?? null)]);
	},

	length(table: Table): number {
		return table.rows.length;
	},
};
