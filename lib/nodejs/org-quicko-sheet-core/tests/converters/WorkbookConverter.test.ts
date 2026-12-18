import { describe, expect, it } from "vitest";
import { ConverterException } from "@org-quicko/core/exceptions";
import * as XLSX from "xlsx";
import { Workbook, WorkbookConverter, type List, type Table } from "../../src";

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

const firstBlock = <B>(workbook: Workbook, index = 0): B => workbook.sheets[0].blocks[index] as B;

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

    it("rejects invalid items before writing them to XLSX", () => {
        const workbook = buildWorkbook();
        for (const item of [{}, { currency: "INR", amount: 0 }]) {
            firstBlock<List>(workbook, 1).items = [item];
            expect(() => converter.toXlsx(workbook)).toThrow(/exactly one key-value pair/);
        }
    });

    it("exports each list entry in order as a separate XLSX row", () => {
        const workbook = buildWorkbook();
        firstBlock<List>(workbook, 1).items = [{ currency: "INR" }, { amount: 0 }, { paid: false }];
        const file = XLSX.write(converter.toXlsx(Workbook.parse(workbook)), { type: "buffer", bookType: "xlsx" });

        expect(firstBlock<List>(converter.toWorkbook(file), 1).items).toEqual([
            { currency: "INR" }, { amount: 0 }, { paid: false },
        ]);
    });

    it("preserves numeric headers and their cells through JSON and XLSX", () => {
        const workbook = buildWorkbook();
        const table = firstBlock<Table>(workbook);
        table.header = [2024, "region", 2025];
        table.rows = [[10, "West", 20]];
        const file = XLSX.write(converter.toXlsx(Workbook.parse(workbook)), { type: "buffer", bookType: "xlsx" });

        expect(firstBlock<Table>(converter.toWorkbook(file))).toEqual(table);
    });

    describe("toXlsx", () => {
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

            const workbook = converter.toWorkbook(buffer, "orders_workbook");

            expect(Workbook.parse(workbook)).toEqual({
                "@entity": "workbook",
                name: "orders_workbook",
                sheets: [{ ...buildWorkbook().sheets[0], name: "orders_sheet" }],
            });
        });

        it("reads MM/dd/yyyy cells as midnight in Asia/Kolkata", () => {
            const buffer = toBuffer([["dates_table"], ["joined_on"], ["11/04/2026"]]);

            const table = firstBlock<Table>(converter.toWorkbook(buffer));

            // 2026-11-04T00:00:00+05:30
            expect(table.rows[0]).toEqual([Date.UTC(2026, 10, 3, 18, 30, 0)]);
        });

        it("keeps text that isn't a valid date as text", () => {
            const buffer = toBuffer([["dates_table"], ["joined_on", "created_epoch"], ["13/40/2026", "yesterday"]]);

            const table = firstBlock<Table>(converter.toWorkbook(buffer));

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

            const { blocks } = converter.toWorkbook(buffer).sheets[0];

            expect(blocks.map((block) => block["@entity"])).toEqual(["table", "list"]);
            expect((blocks[1] as List).items).toEqual([{ key: "value" }]);
        });

        it("reads a table with a header and no rows as empty", () => {
            const buffer = toBuffer([["empty_table"], ["a", "b"]]);

            const table = firstBlock<Table>(converter.toWorkbook(buffer));

            expect(table.header).toEqual(["a", "b"]);
            expect(table.rows).toEqual([]);
        });


        it("uses the file title as the workbook name when no name is given", () => {
            const buffer = XLSX.write(converter.toXlsx(buildWorkbook()), { type: "buffer", bookType: "xlsx" });

            expect(converter.toWorkbook(buffer).name).toBe("orders_workbook");
        });

        it("throws a ConverterException for a block whose first cell isn't text", () => {
            const buffer = toBuffer([[123], ["a"], [1]]);

            expect(() => converter.toWorkbook(buffer)).toThrow(ConverterException);
        });
    });
});
