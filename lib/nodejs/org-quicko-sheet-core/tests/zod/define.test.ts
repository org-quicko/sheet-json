import "reflect-metadata";
import { Expose, Type, instanceToPlain, plainToInstance } from "class-transformer";
import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod";
import { JSONArray } from "@org-quicko/core";
import { Block } from "../../src/beans/Block";
import { Sheet } from "../../src/beans/Sheet";
import { Table } from "../../src/beans/Table";
import { Workbook } from "../../src/beans/Workbook";
import { defineList, defineSheet, defineTable, defineWorkbook } from "../../src/zod";

const PaymentTable = defineTable("payment_table", {
	reference: z.string(),
	amount: z.number(),
	paid_epoch: z.number().nullable(),
});
const PaymentRow = PaymentTable.row;

const SettingsList = defineList("settings_list", {
	currency: z.string(),
	max_retries: z.number(),
});

const SummarySheet = defineSheet("summary_sheet", [PaymentTable, SettingsList]);
const ReportWorkbook = defineWorkbook("report_workbook", [SummarySheet]);

const paymentTableJson = () => ({
	"@entity": "table" as const,
	name: "payment_table",
	metadata: {},
	header: ["reference", "amount", "paid_epoch"],
	rows: [
		["PAY-1", 150, null],
		["PAY-2", 90, 1764547200000],
	] as (string | number | null)[][],
});

const settingsListJson = () => ({
	"@entity": "list" as const,
	name: "settings_list",
	metadata: {},
	items: [{ currency: "INR" }, { max_retries: 3 }] as Record<string, string | number>[],
});

const summarySheetJson = (blocks: object[] = [paymentTableJson(), settingsListJson()]) => ({
	"@entity": "sheet" as const,
	name: "summary_sheet",
	metadata: {},
	blocks,
});

const reportJson = () => ({
	"@entity": "workbook" as const,
	name: "report_workbook",
	metadata: {},
	sheets: [summarySheetJson()],
});

describe("row accessors", () => {
	it("read a cell by its column name", () => {
		const row = ["PAY-1", 150, null];

		expect(PaymentRow.getReference(row)).toBe("PAY-1");
		expect(PaymentRow.getAmount(row)).toBe(150);
		expect(PaymentRow.getPaidEpoch(row)).toBeNull();
	});

	it("return a new row from a setter and leave the given row as it was", () => {
		const row = ["PAY-1", 150, null];

		const paid = PaymentRow.setPaidEpoch(row, 1764547200000);

		expect(PaymentRow.getPaidEpoch(paid)).toBe(1764547200000);
		expect(row).toEqual(["PAY-1", 150, null]);
	});

	it("build a row in header order, with null for a column that has no value", () => {
		const row = PaymentRow.create({ amount: 40, reference: "PAY-3" });

		expect(row).toEqual(["PAY-3", 40, null]);
	});

	it("are named like the generated row class methods", () => {
		expectTypeOf(PaymentRow.getPaidEpoch).returns.toEqualTypeOf<number | null>();
		expectTypeOf(PaymentRow.setAmount).parameter(1).toEqualTypeOf<number>();
		// @ts-expect-error a column that the table does not define has no getter
		expect(PaymentRow.getStatus).toBeUndefined();
	});
});

describe("defineTable", () => {
	it("accepts a table whose cells match the column types", () => {
		const table = PaymentTable.parse(paymentTableJson());

		expect(PaymentTable.getRows(table)).toHaveLength(2);
	});

	it("rejects a cell of the wrong type and names the row and column", () => {
		const json = paymentTableJson();
		json.rows[1][1] = "ninety";

		const result = PaymentTable.schema.safeParse(json);

		expect(result.success).toBe(false);
		expect(result.error?.issues[0].path).toEqual(["rows", 1, 1]);
	});

	it("rejects a header in a different order, because getters read cells by position", () => {
		const json = paymentTableJson();
		json.header = ["amount", "reference", "paid_epoch"];

		expect(PaymentTable.schema.safeParse(json).success).toBe(false);
	});

	it("accepts columns added after the defined ones", () => {
		const json = paymentTableJson();
		json.header.push("note");
		json.rows = json.rows.map((row) => [...row, "x"]);

		const table = PaymentTable.parse(json);

		expect(PaymentRow.getAmount(PaymentTable.getRow(table, 0))).toBe(150);
	});

	it("keeps keys it does not know when it parses", () => {
		const json = { ...paymentTableJson(), owner: "finance" };

		expect(PaymentTable.parse(json)).toHaveProperty("owner", "finance");
	});

	it("adds, replaces and removes rows without changing the given table", () => {
		const table = PaymentTable.parse(paymentTableJson());
		const extra = PaymentRow.create({ reference: "PAY-3", amount: 10 });

		const added = PaymentTable.addRow(table, extra);
		const replaced = PaymentTable.replaceRow(table, 0, extra);
		const removed = PaymentTable.removeRow(table, 0);

		expect(PaymentTable.getRows(added)).toHaveLength(3);
		expect(PaymentTable.getRows(replaced)).toHaveLength(2);
		expect(PaymentRow.getReference(PaymentTable.getRow(replaced, 0))).toBe("PAY-3");
		expect(PaymentRow.getReference(PaymentTable.getRow(removed, 0))).toBe("PAY-2");
		expect(PaymentTable.getRows(table)).toHaveLength(2);
		expect(PaymentRow.getReference(PaymentTable.getRow(table, 0))).toBe("PAY-1");
	});

	it("throws for a row index past the end, like Table", () => {
		const table = PaymentTable.create();

		expect(() => PaymentTable.getRow(table, 0)).toThrow(RangeError);
		expect(() => PaymentTable.removeRow(table, 0)).toThrow(RangeError);
	});

	it("creates an empty table that its own schema accepts", () => {
		expect(PaymentTable.parse(PaymentTable.create())).toEqual(PaymentTable.create());
	});

	it("refuses two columns that would get the same getter", () => {
		expect(() => defineTable("payment_table", { paid_on: z.string(), paidOn: z.string() })).toThrow(/getPaidOn/);
	});

	it("refuses a column name that looks like an array index, because its order is not kept", () => {
		expect(() => defineTable("year_table", { label: z.string(), 2024: z.number() })).toThrow(/2024/);
	});
});

describe("defineList", () => {
	const settings = () => SettingsList.parse(settingsListJson());

	it("reads a value by its key, without regard to case, like List.getItem", () => {
		const list = SettingsList.parse({ ...settings(), items: [{ CURRENCY: "USD" }] });

		expect(SettingsList.getCurrency(settings())).toBe("INR");
		expect(SettingsList.getCurrency(list)).toBe("USD");
		expect(SettingsList.getMaxRetries(SettingsList.create())).toBeUndefined();
	});

	it("replaces the item with the same key, or adds it, and leaves the given list as it was", () => {
		const list = settings();

		const changed = SettingsList.setCurrency(list, "USD");
		const added = SettingsList.setMaxRetries(SettingsList.create(), 5);

		expect(SettingsList.getCurrency(changed)).toBe("USD");
		expect(changed.items).toHaveLength(2);
		expect(SettingsList.getMaxRetries(added)).toBe(5);
		expect(SettingsList.getCurrency(list)).toBe("INR");
	});

	it("rejects a known key with a value of the wrong type", () => {
		const json = { ...settings(), items: [{ max_retries: "three" }] };

		const result = SettingsList.schema.safeParse(json);

		expect(result.success).toBe(false);
		expect(result.error?.issues[0].path).toEqual(["items", 0, "max_retries"]);
	});

	it("accepts keys that the definition does not name", () => {
		const json = { ...settings(), items: [{ region: "south" }] };

		expect(SettingsList.schema.safeParse(json).success).toBe(true);
	});
});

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

describe("defineWorkbook", () => {
	it("changes one cell deep in a workbook and leaves the original as it was", () => {
		const workbook = ReportWorkbook.parse(reportJson());

		const sheet = ReportWorkbook.getSummarySheet(workbook)!;
		const table = SummarySheet.getPaymentTable(sheet)!;
		const row = PaymentRow.setAmount(PaymentTable.getRow(table, 0), 175);
		const updated = ReportWorkbook.setSummarySheet(workbook, SummarySheet.setPaymentTable(sheet, PaymentTable.replaceRow(table, 0, row)));

		const read = (wb: typeof workbook) => PaymentRow.getAmount(PaymentTable.getRow(SummarySheet.getPaymentTable(ReportWorkbook.getSummarySheet(wb)!)!, 0));
		expect(read(updated)).toBe(175);
		expect(read(workbook)).toBe(150);
	});

	it("survives JSON.stringify, so it can pass between server and browser as is", () => {
		const workbook = ReportWorkbook.parse(reportJson());

		expect(ReportWorkbook.parse(JSON.parse(JSON.stringify(workbook)))).toEqual(workbook);
	});

	it("rejects a workbook with another name", () => {
		expect(ReportWorkbook.schema.safeParse({ ...reportJson(), name: "other_workbook" }).success).toBe(false);
	});
});

// The same shape the generator emits for a table, sheet and workbook.
@Reflect.metadata("name", "payment_table")
class PaymentTableClass extends Table {}

@Reflect.metadata("name", "summary_sheet")
class SummarySheetClass extends Sheet {
	@Expose()
	@Type(() => Block, { keepDiscriminatorProperty: true, discriminator: { property: "name", subTypes: [{ value: PaymentTableClass, name: "payment_table" }] } })
	override blocks: Array<Block> = new Array<Block>();
}

@Reflect.metadata("name", "report_workbook")
class ReportWorkbookClass extends Workbook {
	@Expose()
	@Type(() => Sheet, { keepDiscriminatorProperty: true, discriminator: { property: "name", subTypes: [{ value: SummarySheetClass, name: "summary_sheet" }] } })
	override sheets: Array<Sheet> = new Array<Sheet>();
}

describe("interoperability with the classes", () => {
	it("reads the JSON that the classes write", () => {
		const table = new PaymentTableClass();
		table.setHeader(new JSONArray(["reference", "amount", "paid_epoch"]));
		table.addRow(new JSONArray(["PAY-1", 150, null]));
		const sheet = new SummarySheetClass();
		sheet.addBlock(table);
		const workbook = new ReportWorkbookClass();
		workbook.addSheet(sheet);

		const json = ReportWorkbook.parse(instanceToPlain(workbook, { excludeExtraneousValues: true }));

		const read = SummarySheet.getPaymentTable(ReportWorkbook.getSummarySheet(json)!)!;
		expect(PaymentRow.getAmount(PaymentTable.getRow(read, 0))).toBe(150);
	});

	it("gives JSON that the classes read", () => {
		const json = ReportWorkbook.parse(reportJson());

		const instance = plainToInstance(ReportWorkbookClass, json);

		const table = instance.getSheet("summary_sheet")!.getBlock("payment_table") as Table;
		expect(table.getRow(1)).toEqual(["PAY-2", 90, 1764547200000]);
	});
});
