import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { JSONArray } from "@org-quicko/core";
import { Expose, Type, instanceToPlain, plainToInstance } from "class-transformer";
import { Block } from "../../src/beans/Block";
import { Sheet } from "../../src/beans/Sheet";
import { Table } from "../../src/beans/Table";
import { Workbook } from "../../src/beans/Workbook";
import { PaymentTable, PaymentRow, SummarySheet, ReportWorkbook, reportJson } from "./fixtures";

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

describe("defineWorkbook with the generated classes", () => {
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
