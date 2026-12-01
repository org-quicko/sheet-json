import { describe, expect, it } from "vitest";
import { PaymentTable, SettingsList, SummarySheet, paymentTableJson, summarySheetJson } from "./fixtures";

describe("defineSheet", () => {
	const sheet = () => SummarySheet.parse(summarySheetJson());

	const emptySheet = () => SummarySheet.parse(summarySheetJson([]));

	it("gets a block by name, without regard to case, or null", () => {
		const renamed = SummarySheet.parse(summarySheetJson([{ ...paymentTableJson(), name: "PAYMENT_TABLE" }]));

		expect(SummarySheet.getPaymentTable(sheet())?.name).toBe("payment_table");
		expect(SummarySheet.getPaymentTable(renamed)?.name).toBe("PAYMENT_TABLE");
		expect(SummarySheet.getSettingsList(emptySheet())).toBeNull();
	});

	it("creates a sheet with an empty copy of each block, like the generated sheet class", () => {
		const created = SummarySheet.create();

		expect(PaymentTable.getRows(SummarySheet.getPaymentTable(created) as never)).toEqual([]);
		expect(SummarySheet.getSettingsList(created)?.items).toEqual([]);
		expect(SummarySheet.parse(created)).toEqual(created);
	});

	it("replaces the block with the same name, or adds it", () => {
		const replaced = SummarySheet.setPaymentTable(sheet(), PaymentTable.create());
		const added = SummarySheet.setSettingsList(emptySheet(), SettingsList.create());

		expect(replaced.blocks).toHaveLength(2);
		expect(PaymentTable.getRows(SummarySheet.getPaymentTable(replaced)!)).toHaveLength(0);
		expect(added.blocks).toHaveLength(1);
	});

	it("checks each known block against its own definition", () => {
		const table = paymentTableJson();
		table.rows[0][1] = "free";

		const result = SummarySheet.schema.safeParse(summarySheetJson([table]));

		expect(result.success).toBe(false);
		expect(result.error?.issues[0].path).toEqual(["blocks", 0, "rows", 0, 1]);
	});

	it("accepts a block that the definition does not name", () => {
		const json = summarySheetJson([paymentTableJson(), { "@entity": "list", name: "notes_list", metadata: {}, items: [{ note: "ok" }] }]);

		expect(SummarySheet.schema.safeParse(json).success).toBe(true);
	});
});
