import { z } from "zod";
import { Fields, Metadata, Row, jsonValueSchema, metadataSchema, nameSchema } from "./common";
import { toMethodNames } from "./utils/name";
import { RowUtils, TableUtils, createRowUtils, tableUtils } from "./utils/table";

/**
 * A table block as plain JSON.
 */
export type TableJson = {
	"@entity": "table";
	name: string;
	metadata?: Metadata;
	header: string[];
	rows: Row[];
};

/**
 * Accepts any table block. Keys that it does not know are kept.
 */
export const tableJsonSchema = z.looseObject({
	"@entity": z.literal("table"),
	name: z.string(),
	metadata: metadataSchema,
	header: z.array(z.string()),
	rows: z.array(z.array(jsonValueSchema)),
});

/**
 * A table definition: its zod schema, the utils for its rows, and in `row` the utils for the cells of a row.
 */
export type TableDefinition<N extends string = string, C extends Fields = Fields> = {
	readonly entity: "table";
	readonly name: N;
	readonly header: readonly string[];
	readonly schema: z.ZodType<TableJson>;
	/** Utils for the cells of a row, named like the generated row class methods. */
	readonly row: RowUtils<C>;
	parse(json: unknown): TableJson;
	/** Returns an empty table with the defined header. */
	create(): TableJson;
} & TableUtils;

const INDEX_LIKE_NAME = /^(0|[1-9]\d*)$/;

/**
 * Defines a table block by its name and its columns, in header order.
 *
 * The result has a zod schema for the table, utils for its rows, and in `row`
 * a getter and a setter for each column: `getPaidEpoch(row)` and `setPaidEpoch(row, value)`,
 * the same names as the generated row class. No util changes the table or row it gets.
 *
 * @param name - The table name, such as `payment_table`
 * @param columns - Each column name mapped to the zod schema of its cells, in header order
 * @throws `Error` if a column name looks like an array index, such as `2024`, because
 * JavaScript moves such keys to the front of an object and the column order is lost
 * @throws `Error` if two column names give the same util name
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
		row: createRowUtils<C>(header, toMethodNames(name, header)),
		parse: (json) => schema.parse(json),
		create: () => ({ "@entity": "table", name, metadata: {}, header: [...header], rows: [] }),
		...tableUtils,
	};
}
