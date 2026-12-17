import { describe, expect, expectTypeOf, it } from 'vitest';
import { SheetUtils, TableUtils, WorkbookUtils } from '../../src';
import {
  PaymentRow,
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

  it('preserves the row tuple through sheet and block lookups', () => {
    const book = workbook();
    const sheet = WorkbookUtils.getSheet(book, 'SUMMARY_SHEET')!;
    const table = SheetUtils.getBlock(sheet, 'payment_table')!;
    const row = TableUtils.getRow(table, 0);
    expectTypeOf(row).toEqualTypeOf<PaymentTable['rows'][number]>();
    expectTypeOf(table.rows[0][1]).toEqualTypeOf<number>();
    expect(row).toBe(table.rows[0]);

    const block = SheetUtils.getBlock(WorkbookUtils.getSheet(book, 0)!, 0)!;
    if (block['@entity'] === 'table') {
      expectTypeOf(block.rows[0]).toEqualTypeOf<typeof row>();
    }
  });

  it('updates a nested row without replacing its sheet or table', () => {
    const book = workbook();
    const sheet = WorkbookUtils.getSheet<SummarySheet>(book, 'summary_sheet')!;
    const table = SheetUtils.getBlock<PaymentTable>(sheet, 'payment_table')!;
    const row = PaymentRow.parse(['PAY-3', 175, null]);
    TableUtils.addRow(table, row);
    expect(book.sheets[0].blocks[0]).toMatchObject({ rows: expect.arrayContaining([row]) });
  });

  it('replaces only the first matching sheet and removes it by name', () => {
    const book = workbook();
    const sheets = book.sheets;
    const extra = SummarySheet.parse(summarySheetJson([]));
    WorkbookUtils.addSheet(book, extra);
    const replacement = SummarySheet.parse(summarySheetJson());
    WorkbookUtils.replaceSheet(book, replacement);
    expect(sheets[0]).toBe(replacement);
    WorkbookUtils.removeSheet(book, 'SUMMARY_SHEET');
    expect(sheets).toEqual([extra]);
    expect(() => WorkbookUtils.removeSheet(book, 'missing')).toThrow(RangeError);
  });
});
