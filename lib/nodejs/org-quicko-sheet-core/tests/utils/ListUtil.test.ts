import { beforeEach, describe, expect, it } from "vitest";
import { List } from "../../src/beans";
import { ItemUtil, ListUtil } from "../../src/utils";

describe("ListUtil", () => {
    let list: List;

    beforeEach(() => {
        list = ListUtil.create("summary_list");
        ListUtil.addItems(list, [ItemUtil.create("total", 2), ItemUtil.create("owner", null)]);
    });

    it("appends large batches in place and keeps the original items in order", () => {
        const target = list.items;
        const start = target.length;
        const batch = Array(150_000).fill({ paid: false });
        batch.push({ amount: 0 });
        ListUtil.addItems(list, batch);
        expect(list.items).toBe(target);
        expect(target.length).toBe(start + batch.length);
        expect(target[start]).toBe(batch[0]);
        expect(target.at(-1)).toBe(batch.at(-1));
    });

    it("appends its own items only once", () => {
        const before = [...list.items];
        ListUtil.addItems(list, list.items);
        expect(list.items).toEqual([...before, ...before]);
    });

    it("rejects invalid items before changing the list", () => {
        const before = structuredClone(list);
        const invalid = { total: 3, owner: "me" };
        expect(() => List.parse({ ...list, items: [{}] })).toThrow();
        expect(() => ListUtil.addItem(list, {})).toThrow();
        expect(() => ListUtil.addItems(list, [{ paid: false }, invalid])).toThrow();
        expect(() => ListUtil.replaceItem(list, invalid)).toThrow();
        expect(list).toEqual(before);
    });

    it("creates a valid list with no items", () => {
        const empty = ListUtil.create("summary_list");

        expect(List.parse(empty)).toEqual(empty);
        expect(ListUtil.getItems(empty)).toEqual([]);
    });

    it("finds an item by its key, ignoring case", () => {
        expect(ListUtil.getItem(list, "TOTAL")).toEqual({ total: 2 });
        expect(ListUtil.getItem(list, "missing")).toBeNull();
    });

    it("adds items to the end of the list", () => {
        ListUtil.addItem(list, ItemUtil.create("currency", "INR"));

        expect(ListUtil.getItems(list)).toEqual([{ total: 2 }, { owner: null }, { currency: "INR" }]);
    });

    it("replaces the item that has the same key, and keeps its position", () => {
        ListUtil.replaceItem(list, ItemUtil.create("total", 3));

        expect(list.items).toEqual([{ total: 3 }, { owner: null }]);
    });

    it("does not add an item when it replaces a key that the list does not have", () => {
        ListUtil.replaceItem(list, ItemUtil.create("currency", "INR"));

        expect(list.items).toEqual([{ total: 2 }, { owner: null }]);
    });

    it("removes an item by its index", () => {
        ListUtil.removeItem(list, 0);

        expect(list.items).toEqual([{ owner: null }]);
    });

    it("removes an item by its key, ignoring case, and ignores a key that the list does not have", () => {
        ListUtil.removeItem(list, "Total");
        ListUtil.removeItem(list, "missing");

        expect(list.items).toEqual([{ owner: null }]);
    });
});
