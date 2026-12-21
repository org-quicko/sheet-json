import { describe, expect, it } from "vitest";
import { Sheet, Workbook } from "../../src/beans";
import { ListUtil, SheetUtil, TableUtil, WorkbookUtil } from "../../src/utils";

describe("SheetUtil", () => {
    function buildSheet() {
        const table = TableUtil.create("orders_table");
        const list = ListUtil.create("summary_list");
        const sheet = SheetUtil.create("orders_sheet");
        SheetUtil.addBlock(sheet, table);
        SheetUtil.addBlock(sheet, list);
        return { sheet, table, list };
    }

    it("creates a valid sheet with no blocks", () => {
        const empty = SheetUtil.create("orders_sheet");

        expect(Sheet.parse(empty)).toEqual(empty);
    });

    it("finds blocks by index or by name, ignoring case", () => {
        const { sheet, table, list } = buildSheet();

        expect(SheetUtil.getBlock(sheet, 1)).toBe(list);
        expect(SheetUtil.getBlock(sheet, "ORDERS_TABLE")).toBe(table);
        expect(SheetUtil.getBlock(sheet, "missing")).toBeNull();
        expect(() => SheetUtil.getBlock(sheet, 2)).toThrow(RangeError);
    });

    it("replaces and removes blocks by name", () => {
        const { sheet } = buildSheet();
        const replacement = TableUtil.create("orders_table");

        SheetUtil.replaceBlock(sheet, replacement);
        SheetUtil.removeBlock(sheet, "summary_list");

        expect(SheetUtil.getBlocks(sheet)).toEqual([replacement]);
        expect(SheetUtil.getBlock(sheet, 0)).toBe(replacement);
    });

    it("ignores removing or replacing a block it doesn't have", () => {
        const { sheet, table, list } = buildSheet();

        SheetUtil.removeBlock(sheet, "missing");
        SheetUtil.replaceBlock(sheet, TableUtil.create("refunds_table"));

        expect(sheet.blocks).toEqual([table, list]);
    });
});

describe("WorkbookUtil", () => {
    function buildWorkbook() {
        const orders = SheetUtil.create("orders_sheet");
        const summary = SheetUtil.create("summary_sheet");
        const workbook = WorkbookUtil.create("orders_workbook");
        WorkbookUtil.addSheet(workbook, orders);
        WorkbookUtil.addSheet(workbook, summary);
        return { workbook, orders, summary };
    }

    it("creates a workbook that the bean accepts", () => {
        const { workbook } = buildWorkbook();

        expect(Workbook.parse(workbook)).toEqual(workbook);
    });

    it("finds sheets by index or by name, ignoring case", () => {
        const { workbook, orders, summary } = buildWorkbook();

        expect(WorkbookUtil.getSheet(workbook, 0)).toBe(orders);
        expect(WorkbookUtil.getSheet(workbook, "Summary_Sheet")).toBe(summary);
        expect(WorkbookUtil.getSheet(workbook, "missing")).toBeNull();
        expect(() => WorkbookUtil.getSheet(workbook, 2)).toThrow(RangeError);
    });

    it("replaces sheets by name", () => {
        const { workbook, summary } = buildWorkbook();
        const replacement = SheetUtil.create("orders_sheet");

        WorkbookUtil.replaceSheet(workbook, replacement);

        expect(WorkbookUtil.getSheets(workbook)).toEqual([replacement, summary]);
        expect(WorkbookUtil.getSheet(workbook, 0)).toBe(replacement);
    });

    it("removes sheets by name, and throws for a name it doesn't have", () => {
        const { workbook, summary } = buildWorkbook();

        WorkbookUtil.removeSheet(workbook, "orders_sheet");

        expect(workbook.sheets).toEqual([summary]);
        expect(() => WorkbookUtil.removeSheet(workbook, "missing")).toThrow(RangeError);
    });
});
