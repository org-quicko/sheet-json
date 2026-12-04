import "reflect-metadata";
import { JSONArray } from "@org-quicko/core";
import { Expose, Type, instanceToPlain, plainToInstance } from "class-transformer";
import { describe, expect, it } from "vitest";
import { Block } from "../../../src/beans/Block";
import { Sheet } from "../../../src/beans/Sheet";
import { Table } from "../../../src/beans/Table";
import { Workbook as WorkbookClass } from "../../../src/beans/Workbook";
import { SheetUtils, TableUtils, WorkbookUtils, Workbook } from "../../../src/zod";
import { PaymentRow, PaymentTable, SummarySheet, paymentTableJson, reportJson, ReportWorkbook, summarySheetJson } from "../fixtures";

const amountOfFirstPayment = (json: unknown) => {
	const workbook = ReportWorkbook.parse(json);
	const sheet = WorkbookUtils.getSheet<SummarySheet>(workbook, "summary_sheet")!;
	const table = SheetUtils.getBlock<PaymentTable>(sheet, "payment_table")!;
	return PaymentRow.getAmount(TableUtils.getRow(table, 0));
};

describe("Workbook", () => {
	it("accepts any workbook", () => {
		expect(Workbook.safeParse(reportJson()).success).toBe(true);
	});

	it("keeps the keys that the class gets from the core BaseObject", () => {
		const workbook = { ...reportJson(), id: "wb_1", created_at: 1700000000000 };

		expect(Workbook.parse(workbook)).toMatchObject({ id: "wb_1", created_at: 1700000000000 });
	});

	it("checks each cell of an extended workbook and names its path", () => {
		const table = paymentTableJson();
		table.rows[0][1] = "free";

		const result = ReportWorkbook.safeParse({ ...reportJson(), sheets: [summarySheetJson([table])] });

		expect(result.success).toBe(false);
		expect(result.error?.issues[0].path).toEqual(["sheets", 0, "blocks", 0, "rows", 0, 1]);
	});

	it("rejects a block that an extended sheet does not list, like a generated sheet class", () => {
		const notes = { "@entity": "list", name: "notes_list", metadata: {}, items: [] };

		expect(ReportWorkbook.safeParse({ ...reportJson(), sheets: [summarySheetJson([notes])] }).success).toBe(false);
	});

	it("survives JSON.stringify, so it can pass between server and browser as is", () => {
		const workbook = ReportWorkbook.parse(reportJson());

		expect(ReportWorkbook.parse(JSON.parse(JSON.stringify(workbook)))).toEqual(workbook);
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
class ReportWorkbookClass extends WorkbookClass {
	@Expose()
	@Type(() => Sheet, { keepDiscriminatorProperty: true, discriminator: { property: "name", subTypes: [{ value: SummarySheetClass, name: "summary_sheet" }] } })
	override sheets: Array<Sheet> = new Array<Sheet>();
}

describe("Workbook with the generated classes", () => {
	it("reads the JSON that the classes write", () => {
		const table = new PaymentTableClass();
		table.setHeader(new JSONArray(["reference", "amount", "paid_epoch"]));
		table.addRow(new JSONArray(["PAY-1", 150, null]));
		const sheet = new SummarySheetClass();
		sheet.addBlock(table);
		const workbook = new ReportWorkbookClass();
		workbook.addSheet(sheet);

		expect(amountOfFirstPayment(instanceToPlain(workbook, { excludeExtraneousValues: true }))).toBe(150);
	});

	it("gives JSON that the classes read", () => {
		const instance = plainToInstance(ReportWorkbookClass, ReportWorkbook.parse(reportJson()));

		const table = instance.getSheet("summary_sheet")!.getBlock("payment_table") as Table;
		expect(table.getRow(1)).toEqual(["PAY-2", 90, 1764547200000]);
	});
});
