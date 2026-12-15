import { z } from 'zod';
import { MethodName, NameUtils } from '../utils/NameUtils';

/**
 * One table row. Each value belongs to the header column at the same index.
 */
export type Row = z.core.util.JSONType[];

/**
 * Accepts any row.
 */
export const Row: z.ZodType<Row> = z.array(z.json());

/**
 * Marks a row with its table name, so rows of different tables don't mix.
 * A string key, not a unique symbol, so a consumer's emitted declarations can name it.
 */
type TableRow<Name extends string | undefined> = Name extends string
  ? Row & { readonly '~tableName': Name }
  : Row;

/**
 * The methods of one row type: its header, `create`, and a getter and a setter for each column.
 * A setter returns a new row and does not change the row it gets.
 */
export type RowUtil<
  C extends Record<string, z.ZodType>,
  Name extends string | undefined = undefined,
> = {
  readonly header: string[];
  /** Builds a row in header order. A column with no value gets `null`. */
  create(values: {
    [K in Extract<keyof C, string | number>]?: z.output<C[K]> | null;
  }): TableRow<Name>;
} & {
  [K in Extract<keyof C, string | number> as `get${MethodName<`${K}`>}`]: (
    row: TableRow<Name>,
  ) => z.output<C[K]> | null;
} & {
  [K in Extract<keyof C, string | number> as `set${MethodName<`${K}`>}`]: (
    row: TableRow<Name>,
    value: z.output<C[K]> | null,
  ) => TableRow<Name>;
};

/**
 * A row of one table: its schema and its util.
 */
export type RowDefinition<
  C extends Record<string, z.ZodType>,
  Name extends string | undefined = undefined,
> = {
  readonly schema: z.ZodType<TableRow<Name>>;
  readonly util: RowUtil<C, Name>;
};

/**
 * Defines the row of one table by its columns, in header order.
 *
 * Use `schema` for the table's rows, and `util` to read and change a row:
 * `util.getPaidEpoch(row)` and `util.setPaidEpoch(row, value)`.
 * Parsing fills missing trailing cells with `null`.
 *
 * @param columns - Each column name mapped to the zod schema of its cells, in header order
 * @param tableName - The table name, used to identify its row type
 * @param columnOrder - The header order. Supply it when a column name is numeric, such as `2024`.
 * @throws `Error` if the column order is ambiguous or two columns have the same accessor.
 */
export function defineRow<
  C extends Record<string, z.ZodType>,
  Name extends string | undefined = undefined,
>(columns: C, _tableName?: Name, columnOrder?: readonly string[]): RowDefinition<C, Name> {
  const columnNames = Object.keys(columns);
  const header = columnOrder ? [...columnOrder] : columnNames;
  if (columnOrder) {
    if (
      header.length !== columnNames.length ||
      new Set(header).size !== header.length ||
      !header.every((column) => Object.hasOwn(columns, column))
    ) {
      throw new Error('Column order must include each column exactly once.');
    }
  } else {
    const numericColumn = header.find((column) => /^(0|[1-9]\d*)$/.test(column));
    if (numericColumn !== undefined) {
      throw new Error(`Supply the column order for numeric column "${numericColumn}".`);
    }
  }
  NameUtils.assertUniqueMethodNames(header);
  const [firstCell, ...cells] = header.map((column) => columns[column].nullable());
  const tuple = firstCell ? z.tuple([firstCell, ...cells], z.json()) : Row;
  const schema = z.preprocess((input) => {
    if (!Array.isArray(input) || input.length >= header.length) {
      return input;
    }
    return [...input, ...Array<null>(header.length - input.length).fill(null)];
  }, tuple);

  const util: Record<string, unknown> = {
    header,
    create: (values: Record<string, z.core.util.JSONType | undefined>): Row =>
      header.map((column) => (Object.hasOwn(values, column) ? (values[column] ?? null) : null)),
  };
  header.forEach((column, index) => {
    const methodName = NameUtils.toMethodName(column);
    util[`get${methodName}`] = (row: Row) => row[index] ?? null;
    util[`set${methodName}`] = (row: Row, value: z.core.util.JSONType): Row => {
      const updatedRow = Array.from(
        { length: Math.max(row.length, index + 1) },
        (_, cellIndex) => row[cellIndex] ?? null,
      );
      updatedRow[index] = value;
      return updatedRow;
    };
  });
  return { schema, util } as unknown as RowDefinition<C, Name>;
}
