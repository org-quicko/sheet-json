import { z } from "zod";
import { MethodName, NameUtils } from "../utils/NameUtils";
import { JsonValue, jsonValueSchema } from "./BaseObject";

/**
 * One table row. Each value belongs to the header column at the same index.
 */
export type Row = JsonValue[];

/**
 * Accepts any row.
 */
export const rowSchema: z.ZodType<Row> = z.array(jsonValueSchema);

/**
 * A row of one table: its schema, its header, and a getter and a setter for each column,
 * like a generated row class. A setter returns a new row and does not change the row it gets.
 */
export type RowDefinition<C extends Record<string, z.ZodType>> = {
	readonly schema: z.ZodType<Row>;
	readonly header: string[];
	/** Builds a row in header order. A column with no value gets `null`. */
	create(values: { [K in keyof C & string]?: z.output<C[K]> }): Row;
} & {
	[K in keyof C & string as `get${MethodName<K>}`]: (row: Row) => z.output<C[K]>;
} & {
	[K in keyof C & string as `set${MethodName<K>}`]: (row: Row, value: z.output<C[K]>) => Row;
};

/**
 * Defines the row of one table by its columns, in header order.
 *
 * Use `schema` for the table's rows, and the getters and setters to read and change a row:
 * `getPaidEpoch(row)` and `setPaidEpoch(row, value)`, the same names as the generated row class.
 *
 * @param columns - Each column name mapped to the zod schema of its cells, in header order
 * @throws `Error` if a column name looks like an array index, such as `2024`, because
 * JavaScript moves such keys to the front of an object and the column order is lost
 */
export function defineRow<C extends Record<string, z.ZodType>>(columns: C): RowDefinition<C> {
	const header = Object.keys(columns);
	const indexLikeColumn = header.find((column) => /^(0|[1-9]\d*)$/.test(column));
	if (indexLikeColumn !== undefined) {
		throw new Error(`Column "${indexLikeColumn}" looks like an array index, so its position in the header is not kept. Rename the column.`);
	}

	const definition: Record<string, unknown> = {
		schema: z.tuple(Object.values(columns) as [z.ZodType, ...z.ZodType[]]).rest(jsonValueSchema),
		header,
		create: (values: Record<string, JsonValue | undefined>): Row => header.map((column) => values[column] ?? null),
	};
	header.forEach((column, index) => {
		const methodName = NameUtils.toMethodName(column);
		definition[`get${methodName}`] = (row: Row) => row[index];
		definition[`set${methodName}`] = (row: Row, value: JsonValue): Row => {
			const updatedRow = Array.from({ length: Math.max(row.length, index + 1) }, (_, cellIndex) => row[cellIndex] ?? null);
			updatedRow[index] = value;
			return updatedRow;
		};
	});
	return definition as RowDefinition<C>;
}
