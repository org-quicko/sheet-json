import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod";
import { defineTable } from "../../src/zod";
import { PaymentTable, PaymentRow, paymentTableJson } from "./fixtures";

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
