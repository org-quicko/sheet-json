import { z } from "zod";
import { defineList, defineSheet, defineTable, defineWorkbook } from "../../src/zod";

export const PaymentTable = defineTable("payment_table", {
	reference: z.string(),
	amount: z.number(),
	paid_epoch: z.number().nullable(),
});
export const PaymentRow = PaymentTable.row;

export const SettingsList = defineList("settings_list", {
	currency: z.string(),
	max_retries: z.number(),
});

export const SummarySheet = defineSheet("summary_sheet", [PaymentTable, SettingsList]);
export const ReportWorkbook = defineWorkbook("report_workbook", [SummarySheet]);

export const paymentTableJson = () => ({
	"@entity": "table" as const,
	name: "payment_table",
	metadata: {},
	header: ["reference", "amount", "paid_epoch"],
	rows: [
		["PAY-1", 150, null],
		["PAY-2", 90, 1764547200000],
	] as (string | number | null)[][],
});

export const settingsListJson = () => ({
	"@entity": "list" as const,
	name: "settings_list",
	metadata: {},
	items: [{ currency: "INR" }, { max_retries: 3 }] as Record<string, string | number>[],
});

export const summarySheetJson = (blocks: object[] = [paymentTableJson(), settingsListJson()]) => ({
	"@entity": "sheet" as const,
	name: "summary_sheet",
	metadata: {},
	blocks,
});

export const reportJson = () => ({
	"@entity": "workbook" as const,
	name: "report_workbook",
	metadata: {},
	sheets: [summarySheetJson()],
});
