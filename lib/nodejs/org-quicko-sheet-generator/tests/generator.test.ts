import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { ExcelToSchemaGeneratorUtil, JsonToSchemaGeneratorUtil, ZodObjectGeneratorUtil } from "../src/utils";

// A sheet-json workbook, as json-to-schema reads it
const ORDERS_JSON = {
	name: "orders_workbook",
	"@entity": "workbook",
	sheets: [
		{
			name: "orders_sheet",
			"@entity": "sheet",
			blocks: [
				{
					name: "orders_table",
					"@entity": "table",
					header: ["order_id", "amount", "is_paid"],
					rows: [["ORD-1", 250.5, true]],
				},
				{
					name: "summary_list",
					"@entity": "list",
					items: [
						{ total_orders: 1 },
						{ generated_by: "system" },
					],
				},
			],
		},
	],
};

let workDir: string;

beforeEach(() => {
	workDir = fs.mkdtempSync(path.join(os.tmpdir(), "sheet-generator-"));
});

afterEach(() => {
	fs.rmSync(workDir, { recursive: true, force: true });
});

/** Writes an Excel schema definition: a block name row, a meta-header row, then one row per field. */
function writeExcelDefinition(rows: unknown[][]): string {
	const file = path.join(workDir, "orders_workbook.xlsx");
	const workbook = XLSX.utils.book_new();
	XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "orders_sheet");
	XLSX.writeFile(workbook, file);
	return file;
}

/** Finds the schema of the block with the given name, whether inline or in definitions. */
function blockSchema(schema: Record<string, any>, name: string): Record<string, any> {
	const blocks: Record<string, any>[] = [
		...Object.values<Record<string, any>>(schema.definitions ?? {}),
		...schema.properties.sheets.items.oneOf.flatMap((sheet) => sheet.properties.blocks.items.oneOf),
	];
	const block = blocks.find((candidate) => candidate.properties?.name?.enum?.[0] === name);
	if (!block) throw new Error(`No block schema named ${name}`);
	return block;
}

describe("JsonToSchemaGeneratorUtil", () => {
	it("describes the workbook, sheet and block names and entities", () => {
		const schema = JsonToSchemaGeneratorUtil.generate(ORDERS_JSON as any);

		expect(schema.properties.name.enum).toEqual(["orders_workbook"]);
		expect(schema.properties["@entity"].enum).toEqual(["workbook"]);
		expect(schema.properties.sheets.items.oneOf[0].properties.name.enum).toEqual(["orders_sheet"]);
	});

	it("derives the table header and column types from the first row", () => {
		const table = blockSchema(JsonToSchemaGeneratorUtil.generate(ORDERS_JSON as any), "orders_table");

		expect(table.properties.header.items.map((item) => item.enum[0])).toEqual(["order_id", "amount", "is_paid"]);
		expect(table.properties.rows.items.items.map((item) => item.type)).toEqual(["string", "number", "boolean"]);
	});

	it("throws for a workbook without sheets", () => {
		expect(() => JsonToSchemaGeneratorUtil.generate({ name: "empty", "@entity": "workbook", sheets: [] })).toThrow(
			"No sheets found",
		);
	});
});

describe("ExcelToSchemaGeneratorUtil", () => {
	it("reads field types, nullability and enums from the definition rows", () => {
		const file = writeExcelDefinition([
			["orders_table"],
			["field", "null_allowed", "type", "enum"],
			["order_id", "No", "string"],
			["status", "No", "string", "paid,unpaid"],
			["amount", "Yes", "number"],
		]);

		const table = blockSchema(ExcelToSchemaGeneratorUtil.generate(file), "orders_table");
		const header = table.properties.header.items.map((item) => item.enum[0]);
		const columns = table.properties.rows.items.items;

		expect(header).toEqual(["order_id", "status", "amount"]);
		expect(columns[1].enum).toEqual(expect.arrayContaining(["paid", "unpaid"]));
		expect([columns[2].type].flat()).toEqual(expect.arrayContaining(["number", "null"]));
	});

	it("names the workbook after the file and treats blocks ending in _list as lists", () => {
		const file = writeExcelDefinition([
			["summary_list"],
			["field", "null_allowed", "type"],
			["total_orders", "No", "number"],
		]);

		const schema = ExcelToSchemaGeneratorUtil.generate(file);

		expect(schema.properties.name.enum).toEqual(["orders_workbook"]);
		expect(blockSchema(schema, "summary_list").properties["@entity"].enum).toEqual(["list"]);
	});
});

describe("json-to-schema with ZodObjectGeneratorUtil", () => {
	// Inside the package, so the generated imports resolve from its node_modules when the test loads them.
	let zodDir: string;

	beforeEach(() => {
		zodDir = fs.mkdtempSync(path.join(__dirname, "..", ".zod-generated-"));
	});

	afterEach(() => {
		fs.rmSync(zodDir, { recursive: true, force: true });
	});

	it("generates beans that accept the workbook JSON the schema came from", async () => {
		ZodObjectGeneratorUtil.generate(JsonToSchemaGeneratorUtil.generate(ORDERS_JSON as any) as any, zodDir);
		const { OrdersWorkbook } = await import(path.join(zodDir, "index.ts"));

		expect(OrdersWorkbook.parse(ORDERS_JSON)).toEqual(ORDERS_JSON);
	});

	it("generates beans that check object, array and untyped values as JSON, without @org-quicko/core", async () => {
		const json = {
			name: "audit_workbook",
			"@entity": "workbook",
			sheets: [
				{
					name: "audit_sheet",
					"@entity": "sheet",
					blocks: [
						{ name: "events_table", "@entity": "table", header: ["payload", "tags"], rows: [[{ retries: 3 }, ["a", 1]]] },
						{ name: "info_list", "@entity": "list", items: [{ config: { mode: "fast" } }] },
					],
				},
			],
		};
		ZodObjectGeneratorUtil.generate(JsonToSchemaGeneratorUtil.generate(json as any) as any, zodDir);
		const { AuditWorkbook, EventsRow, InfoList } = await import(path.join(zodDir, "index.ts"));
		const generated = fs.readdirSync(zodDir, { recursive: true, encoding: "utf-8" })
			.filter((file) => file.endsWith(".ts"))
			.map((file) => fs.readFileSync(path.join(zodDir, file), "utf-8"))
			.join("\n");

		expect(AuditWorkbook.parse(json)).toEqual(json);
		expect(EventsRow.safeParse(["not an object", []]).success).toBe(false);
		expect(EventsRow.safeParse([{}, { not: "an array" }]).success).toBe(false);
		expect(InfoList.safeParse({ name: "info_list", "@entity": "list", items: [{ config: { when: new Date() } }] }).success).toBe(false);
		expect(generated).not.toContain("@org-quicko/core");
	});
});
