import { describe, expect, it } from "vitest";
import { Workbook } from "../../src/beans";

function buildJson(): Record<string, any> {
    return {
        "@entity": "workbook",
        name: "orders_workbook",
        metadata: { version: 2 },
        sheets: [
            {
                "@entity": "sheet",
                name: "orders_sheet",
                blocks: [
                    {
                        "@entity": "table",
                        name: "orders_table",
                        header: ["id", "tags"],
                        rows: [
                            [1, ["new", "paid"]],
                            [2, null],
                        ],
                    },
                    { "@entity": "list", name: "summary_list", items: [{ total: 2 }, { owner: "first" }, { is_paid: true }, { note: null }] },
                ],
            },
        ],
    };
}

/** Paths of the problems that the schema finds in the given JSON. */
function issuePaths(json: unknown): string[] {
    const result = Workbook.safeParse(json);
    return result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));
}

describe("Workbook bean", () => {
    it("gives back a valid workbook as it is", () => {
        const json = buildJson();

        expect(Workbook.parse(json)).toEqual(json);
    });

    it("survives a JSON round trip", () => {
        const workbook = Workbook.parse(buildJson());

        expect(Workbook.parse(JSON.parse(JSON.stringify(workbook)))).toEqual(workbook);
    });

    it("accepts a workbook without metadata", () => {
        const json = buildJson();
        delete json.metadata;

        expect(issuePaths(json)).toEqual([]);
    });

    it("rejects a node that is not the entity its position needs", () => {
        const json = buildJson();
        json.sheets[0]["@entity"] = "table";

        expect(issuePaths(json)).toEqual(["sheets.0.@entity"]);
    });

    it("rejects a block that is not a table or a list", () => {
        const json = buildJson();
        json.sheets[0].blocks[0]["@entity"] = "chart";

        expect(issuePaths(json)).toEqual(["sheets.0.blocks.0.@entity"]);
    });

    it("reads a table without rows as empty and preserves null metadata", () => {
        const json = buildJson();
        delete json.sheets[0].blocks[0].rows;

        json.metadata = null;
        const parsed = Workbook.parse(json);
        expect(parsed.metadata).toBeNull();
        expect(parsed.sheets[0].blocks[0]).toMatchObject({ rows: [] });
        json.sheets[0].blocks[0].rows = null;
        expect(Workbook.parse(json)).toEqual(parsed);
        json.sheets[0].blocks[0].rows = "invalid";
        expect(Workbook.safeParse(json).success).toBe(false);
    });

    it("keeps the keys of the core base object and removes keys that it does not know", () => {
        const json = { ...buildJson(), id: "wb_1", description: "Orders of one day", unknown_key: true };

        const { unknown_key, ...known } = json;
        expect(Workbook.parse(json)).toEqual(known);
    });

    it("rejects a cell that is not a JSON value", () => {
        const json = buildJson();
        json.sheets[0].blocks[0].rows[0][0] = new Date();

        expect(issuePaths(json)).toEqual(["sheets.0.blocks.0.rows.0.0"]);
    });

    it("accepts an array of primitives as the value of a list item", () => {
        const json = buildJson();
        json.sheets[0].blocks[1].items[1] = { owner: ["first", 2, true, null] };

        expect(issuePaths(json)).toEqual([]);
    });

    it.each([
        ["undefined", undefined],
        ["an object", { name: "first" }],
        ["an array that contains an object", [{ name: "first" }]],
        ["an array that contains an array", [["first"]]],
    ])("rejects %s as the value of a list item", (_kind, value) => {
        const json = buildJson();
        json.sheets[0].blocks[1].items[1] = { owner: value };

        expect(issuePaths(json)).toEqual(["sheets.0.blocks.1.items.1.owner"]);
    });
});
