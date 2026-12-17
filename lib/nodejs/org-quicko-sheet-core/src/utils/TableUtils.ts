import type { JSONValue } from '@org-quicko/core/types';
import type { Table } from '../beans/Table';

const checkIndex = (table: Table, index: number): void => {
  if (!Number.isInteger(index) || index < 0 || index >= table.rows.length) {
    throw new RangeError(`Index out of bounds: ${index}`);
  }
};

/**
 * The methods of `Table`, for a table in plain JSON.
 */
export const TableUtils = {
  /**
   * @throws `RangeError` if the index is out of bounds.
   */
  getRow<T extends Table>(table: T, index: number): T['rows'][number] {
    checkIndex(table, index);
    return table.rows[index];
  },

  addRow<T extends Table>(table: T, row: NoInfer<T['rows'][number]>): void {
    table.rows.push(row);
  },

  addRows<T extends Table>(table: T, rows: NoInfer<T['rows']>): void {
    for (let i = 0, count = rows.length; i < count; i++) table.rows.push(rows[i]);
  },

  /**
   * Removes the last row.
   */
  popRow(table: Table): void {
    table.rows.pop();
  },

  /**
   * @throws `RangeError` if the index is out of bounds.
   */
  replaceRow<T extends Table>(table: T, index: number, row: NoInfer<T['rows'][number]>): void {
    checkIndex(table, index);
    table.rows[index] = row;
  },

  /**
   * @throws `RangeError` if the index is out of bounds.
   */
  removeRow(table: Table, index: number): void {
    checkIndex(table, index);
    table.rows.splice(index, 1);
  },

  /**
   * Returns each column as its header name followed by its values, like `Table.getColumns`.
   */
  getColumns(table: Table): JSONValue[][] {
    return table.header.map((column, columnIndex) => [
      column,
      ...table.rows.map((row) => row[columnIndex] ?? null),
    ]);
  },
};
