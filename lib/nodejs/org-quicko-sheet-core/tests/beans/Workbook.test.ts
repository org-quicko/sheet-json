import { describe, expect, it } from 'vitest';
import { Workbook } from '../../src';
import { paymentTableJson, reportJson, ReportWorkbook, summarySheetJson } from '../fixtures';

describe('Workbook', () => {
  it('accepts any workbook', () => {
    expect(Workbook.safeParse(reportJson()).success).toBe(true);
  });

  it('keeps the keys that the class gets from the core BaseObject', () => {
    const workbook = { ...reportJson(), id: 'wb_1', created_at: 1700000000000 };

    expect(Workbook.parse(workbook)).toMatchObject({ id: 'wb_1', created_at: 1700000000000 });
  });

  it('checks each cell of an extended workbook and names its path', () => {
    const table = paymentTableJson();
    table.rows[0][1] = 'free';

    const result = ReportWorkbook.safeParse({
      ...reportJson(),
      sheets: [summarySheetJson([table])],
    });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(['sheets', 0, 'blocks', 0, 'rows', 0, 1]);
  });

  it('rejects a block that an extended sheet does not list, like a generated sheet class', () => {
    const notes = { '@entity': 'list', name: 'notes_list', metadata: {}, items: [] };

    expect(
      ReportWorkbook.safeParse({ ...reportJson(), sheets: [summarySheetJson([notes])] }).success,
    ).toBe(false);
  });

  it('survives JSON.stringify, so it can pass between server and browser as is', () => {
    const workbook = ReportWorkbook.parse(reportJson());

    expect(ReportWorkbook.parse(JSON.parse(JSON.stringify(workbook)))).toEqual(workbook);
  });
});
