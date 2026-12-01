import { z } from "zod";
import { defineItem, defineRow, listSchema, sheetSchema, tableSchema, workbookSchema } from "../../src/zod";

// The same shapes the generator emits as classes, written as zod schemas.
export const PaymentRow = defineRow({
	reference: z.string(),
	amount: z.number(),
	paid_epoch: z.number().nullable(),
});

export const SettingsItem = defineItem({
	currency: z.string(),
	max_retries: z.number(),
});

export const paymentTableSchema = tableSchema.extend({
	name: z.literal("payment_table"),
	rows: z.array(PaymentRow.schema),
});

export const settingsListSchema = listSchema.extend({
	name: z.literal("settings_list"),
	items: z.array(SettingsItem.schema),
});

export const summarySheetSchema = sheetSchema.extend({
	name: z.literal("summary_sheet"),
	blocks: z.array(z.discriminatedUnion("name", [paymentTableSchema, settingsListSchema])),
});

export const reportWorkbookSchema = workbookSchema.extend({
	name: z.literal("report_workbook"),
	sheets: z.array(summarySheetSchema),
});

export type PaymentTable = z.infer<typeof paymentTableSchema>;
export type SummarySheet = z.infer<typeof summarySheetSchema>;

export const paymentTableJson = () => ({
	"@entity": "table" as const,
	name: "payment_table" as const,
	metadata: {},
	header: ["reference", "amount", "paid_epoch"],
	rows: [
		["PAY-1", 150, null],
		["PAY-2", 90, 1764547200000],
	] as (string | number | null)[][],
});

export const settingsListJson = () => ({
	"@entity": "list" as const,
	name: "settings_list" as const,
	metadata: {},
	items: [{ currency: "INR" }, { max_retries: 3 }] as Record<string, string | number>[],
});

export const summarySheetJson = (blocks: object[] = [paymentTableJson(), settingsListJson()]) => ({
	"@entity": "sheet" as const,
	name: "summary_sheet" as const,
	metadata: {},
	blocks,
});

export const reportJson = () => ({
	"@entity": "workbook" as const,
	name: "report_workbook" as const,
	metadata: {},
	sheets: [summarySheetJson()],
});
