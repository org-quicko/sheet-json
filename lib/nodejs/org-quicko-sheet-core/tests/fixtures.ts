import { z } from 'zod';
import { List, Sheet, Table, Workbook } from '../src';

export const PaymentRow = z.tuple([z.string(), z.number(), z.number().nullable()]);
const SettingsItem = z.union([z.object({ currency: z.string() }), z.object({ max_retries: z.number() })]);

export const PaymentTable = Table.extend({
  name: z.literal('payment_table'),
  rows: z.array(PaymentRow),
});

export const SettingsList = List.extend({
  name: z.literal('settings_list'),
  items: z.array(SettingsItem),
});

export const SummarySheet = Sheet.extend({
  name: z.literal('summary_sheet'),
  blocks: z.array(z.discriminatedUnion('name', [PaymentTable, SettingsList])),
});

export const ReportWorkbook = Workbook.extend({
  name: z.literal('report_workbook'),
  sheets: z.array(SummarySheet),
});

export type PaymentTable = z.infer<typeof PaymentTable>;
export type SummarySheet = z.infer<typeof SummarySheet>;

export const paymentTableJson = () => ({
  '@entity': 'table' as const,
  name: 'payment_table' as const,
  metadata: {},
  header: ['reference', 'amount', 'paid_epoch'],
  rows: [
    ['PAY-1', 150, null],
    ['PAY-2', 90, 1764547200000],
  ] as (string | number | null)[][],
});

export const settingsListJson = () => ({
  '@entity': 'list' as const,
  name: 'settings_list' as const,
  metadata: {},
  items: [{ currency: 'INR' }, { max_retries: 3 }] as z.infer<typeof SettingsItem>[],
});

export const summarySheetJson = (blocks: object[] = [paymentTableJson(), settingsListJson()]) => ({
  '@entity': 'sheet' as const,
  name: 'summary_sheet' as const,
  metadata: {},
  blocks,
});

export const reportJson = () => ({
  '@entity': 'workbook' as const,
  name: 'report_workbook' as const,
  metadata: {},
  sheets: [summarySheetJson()],
});
