import type { Sheet } from '../beans/Sheet';
import type { Workbook } from '../beans/Workbook';
import type { LookupResult } from './LookupResult';
import { NameUtils } from './NameUtils';

/**
 * Looks up a sheet by index or case-insensitive name.
 * @returns The matching sheet, or `null` for a missing name.
 * @throws `RangeError` for an invalid index.
 */
function getSheet<W extends Workbook, K extends string | number>(
  workbook: W,
  indexOrName: K,
): LookupResult<W['sheets'][number], K> | null;
function getSheet<S extends Sheet>(workbook: Workbook, indexOrName: string | number): S | null;
function getSheet(workbook: Workbook, indexOrName: string | number): Sheet | null {
  if (typeof indexOrName === 'number') {
    if (!Number.isInteger(indexOrName) || indexOrName < 0 || indexOrName >= workbook.sheets.length) {
      throw new RangeError(`Index out of bounds: ${indexOrName}`);
    }
    return workbook.sheets[indexOrName];
  }
  return workbook.sheets.find((sheet) => NameUtils.isSameName(sheet.name, indexOrName)) ?? null;
}

export const WorkbookUtils = {
  getSheet,

  addSheet<W extends Workbook>(workbook: W, sheet: W['sheets'][number]): void {
    workbook.sheets.push(sheet);
  },

  /**
   * Replaces the sheet with the same name. If there is no such sheet, the workbook stays the same.
   */
  replaceSheet<W extends Workbook>(workbook: W, sheet: W['sheets'][number]): void {
    const index = workbook.sheets.findIndex((current) => NameUtils.isSameName(current.name, sheet.name));
    if (index !== -1) workbook.sheets[index] = sheet;
  },

  /**
   * Removes the first sheet with the name, like `Workbook.removeSheet`.
   * @throws `RangeError` if no sheet has the name.
   */
  removeSheet<W extends Workbook>(workbook: W, name: string): void {
    const index = workbook.sheets.findIndex((sheet) => NameUtils.isSameName(sheet.name, name));
    if (index === -1) {
      throw new RangeError(`No sheet named ${name}`);
    }
    workbook.sheets.splice(index, 1);
  },
};
