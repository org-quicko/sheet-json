import type { Sheet } from '../beans/Sheet';
import type { Workbook } from '../beans/Workbook';
import { NameUtils } from './NameUtils';

/**
 * The methods of `Workbook`, for a workbook in plain JSON.
 * Names match without regard to case. No method changes the workbook it gets.
 * A method that changes data returns a new workbook.
 */
export const WorkbookUtils = {
  getSheets<W extends Workbook>(workbook: W): W['sheets'] {
    return workbook.sheets;
  },

  /**
   * Gets a sheet by its index or its name. Pass the sheet's type to get it typed:
   * `WorkbookUtils.getSheet<SummarySheet>(workbook, "summary_sheet")`.
   * @returns The sheet, or `null` if no sheet has the name.
   * @throws `RangeError` if the index is out of bounds.
   */
  getSheet<S extends Sheet = Sheet>(workbook: Workbook, indexOrName: number | string): S | null {
    if (typeof indexOrName === 'number') {
      if (
        !Number.isInteger(indexOrName) ||
        indexOrName < 0 ||
        indexOrName >= workbook.sheets.length
      ) {
        throw new RangeError(`Index out of bounds: ${indexOrName}`);
      }
      return workbook.sheets[indexOrName] as S;
    }
    return (
      (workbook.sheets.find((sheet) => NameUtils.isSameName(sheet.name, indexOrName)) as S) ?? null
    );
  },

  addSheet<W extends Workbook>(workbook: W, sheet: W['sheets'][number]): W {
    return { ...workbook, sheets: [...workbook.sheets, sheet] };
  },

  /**
   * Replaces the sheet with the same name. If there is no such sheet, the workbook stays the same.
   */
  replaceSheet<W extends Workbook>(workbook: W, sheet: W['sheets'][number]): W {
    return {
      ...workbook,
      sheets: workbook.sheets.map((currentSheet) =>
        NameUtils.isSameName(currentSheet.name, sheet.name) ? sheet : currentSheet,
      ),
    };
  },

  /**
   * Removes the first sheet with the name, like `Workbook.removeSheet`.
   * @throws `RangeError` if no sheet has the name.
   */
  removeSheet<W extends Workbook>(workbook: W, name: string): W {
    const index = workbook.sheets.findIndex((sheet) => NameUtils.isSameName(sheet.name, name));
    if (index === -1) {
      throw new RangeError(`No sheet named ${name}`);
    }
    return { ...workbook, sheets: workbook.sheets.filter((_, sheetIndex) => sheetIndex !== index) };
  },

  length(workbook: Workbook): number {
    return workbook.sheets.length;
  },
};
