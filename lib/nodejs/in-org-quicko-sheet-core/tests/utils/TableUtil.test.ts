import { beforeEach, describe, expect, it } from "vitest";
import { Table } from "../../src/beans";
import { TableUtil } from "../../src/utils";

describe("TableUtil", () => {
    let table: Table;

    beforeEach(() => {
        table = TableUtil.create("orders_table");
        TableUtil.setHeader(table, ["id", "name"]);
        TableUtil.addRows(table, [
            [1, "first"],
            [2, "second"],
        ]);
    });

    it("creates a valid table with an empty header and no rows", () => {
        const empty = TableUtil.create("orders_table");

        expect(Table.parse(empty)).toEqual(empty);
        expect(TableUtil.getHeader(empty)).toEqual([]);
    });

    it("returns a copy of a row, so changing it leaves the table as it was", () => {
        const row = TableUtil.getRow(table, 0);
        row.push("extra");

        expect(TableUtil.getRow(table, 0)).toEqual([1, "first"]);
    });

    it("throws for a row index past the end", () => {
        expect(() => TableUtil.getRow(table, 2)).toThrow(RangeError);
        expect(() => TableUtil.removeRow(table, 2)).toThrow(RangeError);
    });

    it("adds, replaces, removes and pops rows", () => {
        TableUtil.addRow(table, [3, "third"]);
        TableUtil.replaceRow(table, 0, [10, "tenth"]);
        TableUtil.removeRow(table, 1);
        TableUtil.popRow(table);

        expect(TableUtil.getRows(table)).toEqual([[10, "tenth"]]);
    });

    it("builds one column per header, filling missing cells with null", () => {
        TableUtil.addRow(table, [3]);

        expect(TableUtil.getColumns(table)).toEqual([
            ["id", 1, 2, 3],
            ["name", "first", "second", null],
        ]);
    });

    it("has no columns without a header", () => {
        expect(TableUtil.getColumns(TableUtil.create("orders_table"))).toEqual([]);
    });
});
