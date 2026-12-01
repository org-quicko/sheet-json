import { z } from "zod";
import { AccessorName, toAccessorNames } from "./accessorName";
import { Fields, nameSchema } from "./validation";
import { JsonValue, Row, TableJson } from "./WorkbookJson";
import { jsonValueSchema, metadataSchema } from "./workbookJsonSchema";

/**
 * Typed getters and setters for the cells of one row, plus `create`.
 * A setter returns a new row and does not change the row it gets.
 */
export type RowAccessors<C extends Fields> = {
	[K in keyof C & string as `get${AccessorName<K>}`]: (row: Row) => z.output<C[K]>;
} & {
	[K in keyof C & string as `set${AccessorName<K>}`]: (row: Row, value: z.output<C[K]>) => Row;
} & {
	/** Builds a row in header order. A column with no value gets `null`. */
	create(values: { [K in keyof C & string]?: z.output<C[K]> }): Row;
};

/**
 * A table definition: its zod schema, row operations and row accessors.
 */
export type TableDefinition<N extends string = string, C extends Fields = Fields> = {
	readonly entity: "table";
	readonly name: N;
	readonly header: readonly string[];
	readonly schema: z.ZodType<TableJson>;
	/** Getters and setters for the cells of a row, like the generated row class. */
	readonly row: RowAccessors<C>;
	parse(json: unknown): TableJson;
	/** Returns an empty table with the defined header. */
	create(): TableJson;
	getRows(table: TableJson): Row[];
	/** @throws `RangeError` if the index is out of bounds. */
	getRow(table: TableJson, index: number): Row;
	addRow<T extends TableJson>(table: T, row: Row): T;
	/** @throws `RangeError` if the index is out of bounds. */
	replaceRow<T extends TableJson>(table: T, index: number, row: Row): T;
	/** @throws `RangeError` if the index is out of bounds. */
	removeRow<T extends TableJson>(table: T, index: number): T;
};

const INDEX_LIKE_NAME = /^(0|[1-9]\d*)$/;

const checkRowIndex = (table: TableJson, index: number): void => {
	if (!Number.isInteger(index) || index < 0 || index >= table.rows.length) {
		throw new RangeError(`Index out of bounds: ${index}`);
	}
};

const createRowAccessors = <C extends Fields>(header: string[], accessorNames: string[]): RowAccessors<C> => {
	const rowAccessors: Record<string, unknown> = {
		create: (values: Record<string, JsonValue | undefined>): Row => header.map((column) => values[column] ?? null),
	};
	accessorNames.forEach((accessorName, columnIndex) => {
		rowAccessors[`get${accessorName}`] = (row: Row) => row[columnIndex];
		rowAccessors[`set${accessorName}`] = (row: Row, value: JsonValue): Row => {
			const updatedRow = [...row];
			while (updatedRow.length < columnIndex) updatedRow.push(null);
			updatedRow[columnIndex] = value;
			return updatedRow;
		};
	});
	return rowAccessors as RowAccessors<C>;
};

/**
 * Defines a table block by its name and its columns, in header order.
 *
 * The result has a zod schema for the table, operations on its rows, and in `row`
 * a getter and a setter for each column: `getPaidEpoch(row)` and `setPaidEpoch(row, value)`,
 * the same names as the generated row class. Nothing changes the table or row it gets.
 *
 * @param name - The table name, such as `payment_table`
 * @param columns - Each column name mapped to the zod schema of its cells, in header order
 * @throws `Error` if a column name looks like an array index, such as `2024`, because
 * JavaScript moves such keys to the front of an object and the column order is lost
 * @throws `Error` if two column names give the same accessor name
 */
export function defineTable<const N extends string, C extends Fields>(name: N, columns: C): TableDefinition<N, C> {
	const header = Object.keys(columns);
	const indexLikeColumn = header.find((column) => INDEX_LIKE_NAME.test(column));
	if (indexLikeColumn !== undefined) {
		throw new Error(`Column "${indexLikeColumn}" in "${name}" looks like an array index, so its position in the header is not kept. Rename the column.`);
	}

	const schema = z.looseObject({
		"@entity": z.literal("table"),
		name: nameSchema(name),
		metadata: metadataSchema,
		header: z.array(z.string()).refine((tableHeader) => header.every((column, index) => tableHeader[index] === column), {
			message: `The header must start with ${header.join(", ")}, in this order`,
		}),
		rows: z.array(z.tuple(Object.values(columns) as [z.ZodType, ...z.ZodType[]]).rest(jsonValueSchema)),
	}) as unknown as z.ZodType<TableJson>;

	return {
		entity: "table",
		name,
		header,
		schema,
		row: createRowAccessors<C>(header, toAccessorNames(name, header)),
		parse: (json) => schema.parse(json),
		create: () => ({ "@entity": "table", name, metadata: {}, header: [...header], rows: [] }),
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
}
