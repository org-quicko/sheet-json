import { describe, expect, it } from "vitest";
import { ConverterException } from "@org-quicko/core";
import * as XLSX from "xlsx";
import { WorkbookConverter } from "../../src/converters/WorkbookConverter";
import { List, Table, Workbook } from "../../src/beans";
import { WorkbookUtil } from "../../src/utils";

// 2026-11-03T20:15:00Z, which is 2026-11-04 01:45 in Asia/Kolkata (UTC+05:30)
const EPOCH = Date.UTC(2026, 10, 3, 20, 15, 0);

function buildWorkbook(sheetName = "com.example.reports.orders_sheet"): Workbook {
    return {
        "@entity": "workbook",
        name: "orders_workbook",
        sheets: [
            {
                "@entity": "sheet",
                name: sheetName,
                blocks: [
                    {
                        "@entity": "table",
                        name: "orders_table",
                        header: ["id", "name", "created_at_epoch"],
                        rows: [
                            [1, "first", EPOCH],
                            [2, "second", null],
                        ],
                    },
                    {
                        "@entity": "list",
                        name: "summary_list",
                        items: [{ total: 2 }, { generated_at_epoch: EPOCH }],
                    },
                ],
            },
        ],
    };
}

function cells(xlsx: XLSX.WorkBook, sheetName: string): unknown[][] {
    return XLSX.utils.sheet_to_json(xlsx.Sheets[sheetName], { header: 1, raw: true, defval: null, blankrows: true });
}

function toBuffer(rows: unknown[][]): Buffer {
    const xlsx = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(xlsx, XLSX.utils.aoa_to_sheet(rows), "Sheet1");
    return XLSX.write(xlsx, { type: "buffer", bookType: "xlsx" });
}

describe("WorkbookConverter", () => {
    const converter = new WorkbookConverter();

    it("rejects a multi-key item instead of losing a value on export", () => {
        const workbook = buildWorkbook();
        (workbook.sheets[0].blocks[1] as List).items = [{ amount: 0, paid: false }];
        expect(() => converter.toXlsx(workbook)).toThrow(/exactly one key-value pair/);
    });

    it("preserves numeric headers and their cells through JSON and XLSX", () => {
        const workbook = buildWorkbook();
        const table = workbook.sheets[0].blocks[0] as Table;
        table.header = [2024, "region", 2025];
        table.rows = [[10, "West", 20]];
        const file = XLSX.write(converter.toXlsx(Workbook.parse(workbook)), { type: "buffer", bookType: "xlsx" });
        expect(converter.toWorkbook(file).sheets[0].blocks[0]).toEqual(table);
    });

    describe("toXlsx", () => {
        it("keeps subsequent blocks aligned after writing a table without date conversion", () => {
            const workbook = buildWorkbook();
            const table = workbook.sheets[0].blocks[0] as Table;
            table.header = ["id", "paid"];
            table.rows = [[0, false], [1], [2, true]];
            const before = structuredClone(workbook);
            const file = XLSX.write(converter.toXlsx(workbook), { type: "buffer", bookType: "xlsx" });
            const [orders, summary] = converter.toWorkbook(file).sheets[0].blocks;

            expect(workbook).toEqual(before);
            expect(orders).toMatchObject({ rows: [[0, false], [1, null], [2, true]] });
            expect(summary).toMatchObject({ name: "summary_list", items: [{ total: 2 }, expect.anything()] });
        });

        it("names the sheet after the last segment of the sheet name", () => {
            const xlsx = converter.toXlsx(buildWorkbook());

            expect(xlsx.SheetNames).toEqual(["orders_sheet"]);
            expect(xlsx.Props?.Title).toBe("orders_workbook");
        });

        it("keeps only the last 31 characters of a long sheet name", () => {
            const workbook = buildWorkbook("a_sheet_name_that_is_longer_than_thirty_one_chars");

            const [name] = converter.toXlsx(workbook).SheetNames;
            expect(name).toHaveLength(31);
            expect("a_sheet_name_that_is_longer_than_thirty_one_chars".endsWith(name)).toBe(true);
        });

        it("writes a table and a list with two blank lines between them", () => {
            const rows = cells(converter.toXlsx(buildWorkbook()), "orders_sheet");

            expect(rows[0]).toEqual(["orders_table", null, null]);
            expect(rows[1]).toEqual(["id", "name", "created_at_epoch"]);
            expect(rows[2][0]).toBe(1);
            expect(rows[3]).toEqual([2, "second", null]);
            expect(rows[4]).toEqual([null, null, null]);
            expect(rows[5]).toEqual([null, null, null]);
            expect(rows[6][0]).toBe("summary_list");
            expect(rows[7].slice(0, 2)).toEqual(["total", 2]);
        });

        it("prints epoch table cells as ISO dates in Asia/Kolkata", () => {
            const rows = cells(converter.toXlsx(buildWorkbook()), "orders_sheet");

            expect(rows[2]).toEqual([1, "first", "2026-11-04T01:45:00+05:30"]);
        });

        it("prints epoch list values as ISO dates with milliseconds in Asia/Kolkata", () => {
            const rows = cells(converter.toXlsx(buildWorkbook()), "orders_sheet");

            expect(rows[8].slice(0, 2)).toEqual(["generated_at_epoch", "2026-11-04T01:45:00.000+05:30"]);
        });
    });

    describe("toWorkbook", () => {
        it("reads back the table rows and list items written by toXlsx", () => {
            const buffer = XLSX.write(converter.toXlsx(buildWorkbook()), { type: "buffer", bookType: "xlsx" });

            const workbook = converter.toWorkbook(buffer);
            const [table, list] = workbook.sheets[0].blocks as [Table, List];

            expect(workbook.name).toBe("orders_workbook");
            expect(table.header).toEqual(["id", "name", "created_at_epoch"]);
            expect(table.rows).toEqual([
                [1, "first", EPOCH],
                [2, "second", null],
            ]);
            expect(list.items).toEqual([{ total: 2 }, { generated_at_epoch: EPOCH }]);
        });

        it("names the workbook with the given name", () => {
            const buffer = toBuffer([["dates_table"], ["joined_on"]]);

            expect(converter.toWorkbook(buffer, "dates_workbook").name).toBe("dates_workbook");
        });

        it("reads MM/dd/yyyy cells as midnight in Asia/Kolkata", () => {
            const buffer = toBuffer([["dates_table"], ["joined_on"], ["11/04/2026"]]);

            const table = converter.toWorkbook(buffer).sheets[0].blocks[0] as Table;

            // 2026-11-04T00:00:00+05:30
            expect(table.rows[0]).toEqual([Date.UTC(2026, 10, 3, 18, 30, 0)]);
        });

        it("keeps text that isn't a valid date as text", () => {
            const buffer = toBuffer([["dates_table"], ["joined_on", "created_epoch"], ["13/40/2026", "yesterday"]]);

            const table = converter.toWorkbook(buffer).sheets[0].blocks[0] as Table;

            expect(table.rows[0]).toEqual(["13/40/2026", "yesterday"]);
        });

        it("splits blocks on blank lines and treats names ending in 'list' as lists", () => {
            const buffer = toBuffer([
                ["first_table"],
                ["a"],
                [1],
                [],
                ["details_list"],
                ["key", "value"],
            ]);

            const blocks = converter.toWorkbook(buffer).sheets[0].blocks;

            expect(blocks).toHaveLength(2);
            expect(blocks.map((block) => block["@entity"])).toEqual(["table", "list"]);
            expect((blocks[1] as List).items).toEqual([{ key: "value" }]);
        });

        it("reads a table with a header and no rows as empty", () => {
            const buffer = toBuffer([["empty_table"], ["a", "b"]]);

            const table = converter.toWorkbook(buffer).sheets[0].blocks[0] as Table;

            expect(table.header).toEqual(["a", "b"]);
            expect(table.rows).toEqual([]);
        });

        it("reads a sheet with no cells as a sheet with no blocks", () => {
            expect(converter.toWorkbook(toBuffer([])).sheets[0].blocks).toEqual([]);
        });

        it("is what WorkbookUtil.fromXlsx and WorkbookUtil.toXlsx use", () => {
            const xlsx = WorkbookUtil.toXlsx(buildWorkbook());
            const workbook = WorkbookUtil.fromXlsx(XLSX.write(xlsx, { type: "buffer", bookType: "xlsx" }));

            expect(xlsx.SheetNames).toEqual(["orders_sheet"]);
            expect((workbook.sheets[0].blocks[0] as Table).rows[0]).toEqual([1, "first", EPOCH]);
        });

        it("throws a ConverterException for a block whose first cell isn't text", () => {
            const buffer = toBuffer([[123], ["a"], [1]]);

            expect(() => converter.toWorkbook(buffer)).toThrow(ConverterException);
        });
    });
});
