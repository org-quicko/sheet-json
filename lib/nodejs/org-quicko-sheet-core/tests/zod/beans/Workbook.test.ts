import "reflect-metadata";
import { JSONArray } from "@org-quicko/core";
import { Expose, Type, instanceToPlain, plainToInstance } from "class-transformer";
import { describe, expect, it } from "vitest";
import { Block } from "../../../src/beans/Block";
import { Sheet } from "../../../src/beans/Sheet";
import { Table } from "../../../src/beans/Table";
import { Workbook } from "../../../src/beans/Workbook";
import { SheetUtils, TableUtils, WorkbookUtils, workbookSchema } from "../../../src/zod";
import { PaymentRow, PaymentTable, SummarySheet, paymentTableJson, reportJson, reportWorkbookSchema, summarySheetJson } from "../fixtures";

const amountOfFirstPayment = (json: unknown) => {
	const workbook = reportWorkbookSchema.parse(json);
	const sheet = WorkbookUtils.getSheet<SummarySheet>(workbook, "summary_sheet")!;
	const table = SheetUtils.getBlock<PaymentTable>(sheet, "payment_table")!;
	return PaymentRow.getAmount(TableUtils.getRow(table, 0));
};

describe("workbookSchema", () => {
	it("accepts any workbook", () => {
		expect(workbookSchema.safeParse(reportJson()).success).toBe(true);
	});

	it("checks each cell of an extended workbook and names its path", () => {
		const table = paymentTableJson();
		table.rows[0][1] = "free";

		const result = reportWorkbookSchema.safeParse({ ...reportJson(), sheets: [summarySheetJson([table])] });

		expect(result.success).toBe(false);
		expect(result.error?.issues[0].path).toEqual(["sheets", 0, "blocks", 0, "rows", 0, 1]);
	});

	it("rejects a block that an extended sheet does not list, like a generated sheet class", () => {
		const notes = { "@entity": "list", name: "notes_list", metadata: {}, items: [] };

		expect(reportWorkbookSchema.safeParse({ ...reportJson(), sheets: [summarySheetJson([notes])] }).success).toBe(false);
	});

	it("survives JSON.stringify, so it can pass between server and browser as is", () => {
		const workbook = reportWorkbookSchema.parse(reportJson());

		expect(reportWorkbookSchema.parse(JSON.parse(JSON.stringify(workbook)))).toEqual(workbook);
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

describe("workbookSchema with the generated classes", () => {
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
		const instance = plainToInstance(ReportWorkbookClass, reportWorkbookSchema.parse(reportJson()));

		const table = instance.getSheet("summary_sheet")!.getBlock("payment_table") as Table;
		expect(table.getRow(1)).toEqual(["PAY-2", 90, 1764547200000]);
	});
});
