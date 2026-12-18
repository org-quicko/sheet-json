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

    it("appends large batches in place and keeps the original rows in order", () => {
        const target = table.rows;
        const start = target.length;
        const batch = Array(150_000).fill([3, "third"]);
        batch.push([4, "fourth"]);
        TableUtil.addRows(table, batch);
        expect(table.rows).toBe(target);
        expect(target.length).toBe(start + batch.length);
        expect(target[start]).toBe(batch[0]);
        expect(target.at(-1)).toBe(batch.at(-1));
    });

    it("appends its own rows only once", () => {
        const before = [...table.rows];
        TableUtil.addRows(table, table.rows);
        expect(table.rows).toEqual([...before, ...before]);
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

    it("isolates nested cells in a copied row and keeps direct access live", () => {
        const cell = { tags: ["first"] };
        TableUtil.addRow(table, [3, cell]);
        const copy = TableUtil.getRow(table, 2);
        (copy[1] as typeof cell).tags.push("second");
        expect(cell.tags).toEqual(["first"]);
        expect(TableUtil.getRows(table)[2][1]).toBe(cell);
    });

    it("preserves splice behavior when replacing a row outside the usual range", () => {
        TableUtil.replaceRow(table, -1, [3]);
        TableUtil.replaceRow(table, 10, [4]);
        expect(table.rows).toEqual([[1, "first"], [3], [4]]);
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
