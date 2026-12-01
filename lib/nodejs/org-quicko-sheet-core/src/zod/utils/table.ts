import type { z } from "zod";
import type { Fields, JsonValue, Row } from "../common";
import type { TableJson } from "../table";
import { MethodName } from "./name";

/**
 * Utils for the cells of one row: a getter and a setter for each column, plus `create`.
 * A setter returns a new row and does not change the row it gets.
 */
export type RowUtils<C extends Fields> = {
	[K in keyof C & string as `get${MethodName<K>}`]: (row: Row) => z.output<C[K]>;
} & {
	[K in keyof C & string as `set${MethodName<K>}`]: (row: Row, value: z.output<C[K]>) => Row;
} & {
	/** Builds a row in header order. A column with no value gets `null`. */
	create(values: { [K in keyof C & string]?: z.output<C[K]> }): Row;
};

/**
 * Utils for the rows of a table. No util changes the table it gets.
 */
export type TableUtils = {
	getRows(table: TableJson): Row[];
	/** @throws `RangeError` if the index is out of bounds. */
	getRow(table: TableJson, index: number): Row;
	addRow<T extends TableJson>(table: T, row: Row): T;
	/** @throws `RangeError` if the index is out of bounds. */
	replaceRow<T extends TableJson>(table: T, index: number, row: Row): T;
	/** @throws `RangeError` if the index is out of bounds. */
	removeRow<T extends TableJson>(table: T, index: number): T;
};

const checkRowIndex = (table: TableJson, index: number): void => {
	if (!Number.isInteger(index) || index < 0 || index >= table.rows.length) {
		throw new RangeError(`Index out of bounds: ${index}`);
	}
};

/**
 * Creates the row utils of a table.
 * @param header - The column names, in header order
 * @param methodNames - The util name part of each column, from `toMethodNames`
 */
export const createRowUtils = <C extends Fields>(header: string[], methodNames: string[]): RowUtils<C> => {
	const rowUtils: Record<string, unknown> = {
		create: (values: Record<string, JsonValue | undefined>): Row => header.map((column) => values[column] ?? null),
	};
	methodNames.forEach((methodName, columnIndex) => {
		rowUtils[`get${methodName}`] = (row: Row) => row[columnIndex];
		rowUtils[`set${methodName}`] = (row: Row, value: JsonValue): Row => {
			const updatedRow = [...row];
			while (updatedRow.length < columnIndex) updatedRow.push(null);
			updatedRow[columnIndex] = value;
			return updatedRow;
		};
	});
	return rowUtils as RowUtils<C>;
};

/**
 * Utils for the rows of any table.
 */
export const tableUtils: TableUtils = {
	getRows: (table) => table.rows,
	getRow: (table, index) => {
		checkRowIndex(table, index);
		return table.rows[index];
	},
	addRow: (table, row) => ({ ...table, rows: [...table.rows, row] }),
	replaceRow: (table, index, row) => {
		checkRowIndex(table, index);
		return { ...table, rows: table.rows.map((currentRow, rowIndex) => (rowIndex === index ? row : currentRow)) };
	},
	removeRow: (table, index) => {
		checkRowIndex(table, index);
		return { ...table, rows: table.rows.filter((_, rowIndex) => rowIndex !== index) };
	},
};
