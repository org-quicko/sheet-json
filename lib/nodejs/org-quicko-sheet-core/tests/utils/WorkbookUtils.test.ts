import { describe, expect, it } from 'vitest';
import { SheetUtils, TableUtils, WorkbookUtils } from '../../src';
import {
  PaymentRowUtil,
  PaymentTable,
  SummarySheet,
  reportJson,
  ReportWorkbook,
  summarySheetJson,
} from '../fixtures';

describe('WorkbookUtils', () => {
  const workbook = () => ReportWorkbook.parse(reportJson());

  it('gets a sheet by its name, without regard to case, or by its index, like Workbook.getSheet', () => {
    expect(WorkbookUtils.getSheet(workbook(), 'Summary_Sheet')?.name).toBe('summary_sheet');
    expect(WorkbookUtils.getSheet(workbook(), 0)?.name).toBe('summary_sheet');
    expect(WorkbookUtils.getSheet(workbook(), 'missing')).toBeNull();
    expect(() => WorkbookUtils.getSheet(workbook(), 1)).toThrow(RangeError);
  });

  it('changes one cell deep in a workbook and leaves the original as it was', () => {
    const original = workbook();
    const sheet = WorkbookUtils.getSheet<SummarySheet>(original, 'summary_sheet')!;
    const table = SheetUtils.getBlock<PaymentTable>(sheet, 'payment_table')!;

    const row = PaymentRowUtil.setAmount(TableUtils.getRow(table, 0), 175);
    const updated = WorkbookUtils.replaceSheet(
      original,
      SheetUtils.replaceBlock(sheet, TableUtils.replaceRow(table, 0, row)),
    );

    const firstAmount = (wb: typeof original) =>
      PaymentRowUtil.getAmount(
        TableUtils.getRow(
          SheetUtils.getBlock<PaymentTable>(
            WorkbookUtils.getSheet<SummarySheet>(wb, 0)!,
            'payment_table',
          )!,
          0,
        ),
      );
    expect(firstAmount(updated)).toBe(175);
    expect(firstAmount(original)).toBe(150);
  });

  it('adds and removes sheets, and throws for a name it does not have, like Workbook.removeSheet', () => {
    const added = WorkbookUtils.addSheet(workbook(), SummarySheet.parse(summarySheetJson([])));

    expect(WorkbookUtils.length(added)).toBe(2);
    expect(WorkbookUtils.length(WorkbookUtils.removeSheet(workbook(), 'summary_sheet'))).toBe(0);
    expect(() => WorkbookUtils.removeSheet(workbook(), 'missing')).toThrow(RangeError);
  });
});
