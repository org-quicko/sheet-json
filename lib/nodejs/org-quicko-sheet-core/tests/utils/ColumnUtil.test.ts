import { describe, expect, it } from "vitest";
import { Column, ColumnUtil, TableUtil } from "../../index";

describe("Column", () => {
    it("preserves the header and cells from the table in row order", () => {
        const table = TableUtil.create("sales_table");
        TableUtil.setHeader(table, ["region", 2025]);
        TableUtil.addRows(table, [["West", 0], ["East"], ["North", 12]]);
        const columns = TableUtil.getColumns(table).map((column) => Column.parse(column));

        expect(columns.map(ColumnUtil.getColumnHeader)).toEqual(["region", "2025"]);
        expect(columns[1]).toEqual([2025, 0, null, 12]);
    });

    it("preserves a numeric zero header", () => {
        expect(ColumnUtil.getColumnHeader(Column.parse([0, 42]))).toBe("0");
    });

    it("returns an empty header for an empty column", () => {
        expect(ColumnUtil.getColumnHeader(Column.parse([]))).toBe("");
    });
});
