import { describe, expect, it } from "vitest";
import { ItemUtil } from "../../src/utils";

describe("ItemUtil", () => {
    it("returns the key and the value as a boolean, number or string", () => {
        const item = ItemUtil.create("count", "42");

        expect(item).toEqual({ count: "42" });
        expect(ItemUtil.getKey(item)).toBe("count");
        expect(ItemUtil.getValue(item)).toBe("42");
        expect(ItemUtil.getNumberValue(item)).toBe(42);
        expect(ItemUtil.getStringValue(item)).toBe("42");
        expect(ItemUtil.getBooleanValue(item)).toBe(true);
    });

    it("returns NaN for a value that isn't a number", () => {
        expect(ItemUtil.getNumberValue(ItemUtil.create("name", "first"))).toBeNaN();
    });

    it("treats empty and zero values as false", () => {
        expect(ItemUtil.getBooleanValue(ItemUtil.create("a", ""))).toBe(false);
        expect(ItemUtil.getBooleanValue(ItemUtil.create("b", 0))).toBe(false);
        expect(ItemUtil.getBooleanValue(ItemUtil.create("c", null))).toBe(false);
    });

    it("equals another item with the same key, ignoring case, and the same value", () => {
        const item = ItemUtil.create("Total", 2);

        expect(ItemUtil.equals(item, ItemUtil.create("total", 2))).toBe(true);
        expect(ItemUtil.equals(item, ItemUtil.create("total", "2"))).toBe(false);
        expect(ItemUtil.equals(item, ItemUtil.create("count", 2))).toBe(false);
    });
});
