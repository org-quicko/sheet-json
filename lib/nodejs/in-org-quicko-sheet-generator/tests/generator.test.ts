import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { ExcelToSchemaGeneratorUtil, JsonToSchemaGeneratorUtil, ObjectGeneratorUtil } from "../src/utils";

const PACKAGE_DIR = path.resolve(__dirname, "..");
const SHEET_LIBRARY = path.resolve(PACKAGE_DIR, "..", "in-org-quicko-sheet-core", "index.ts");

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
	// Inside the package, so that the generated code can import zod
	workDir = fs.mkdtempSync(path.join(__dirname, ".generated-"));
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

function read(...segments: string[]): string {
	return fs.readFileSync(path.join(workDir, ...segments), "utf-8");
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

describe("ObjectGeneratorUtil", () => {
	/** Generates the code for a schema and loads it. */
	async function generate(schema: Record<string, any>): Promise<Record<string, any>> {
		ObjectGeneratorUtil.generate(schema as any, workDir);
		return import(path.join(workDir, "index.ts"));
	}

	it("keeps different dividend columns in each sheet with the same table name", async () => {
		const sheets = ["stock_sheet", "mutual_fund_sheet"].map((name, index) => ({
			name, "@entity": "sheet",
			blocks: [{ name: "dividend_table", "@entity": "table", header: index ? ["amount"] : ["per_share", "amount"], rows: index ? [[10]] : [[2, 10]] }],
		}));
		const data = { name: "tradebook_workbook", "@entity": "workbook", sheets };
		const { TradebookWorkbook } = await generate(JsonToSchemaGeneratorUtil.generate(data as any));
		expect(TradebookWorkbook.parse(data)).toEqual(data);
		sheets[0].blocks = sheets[1].blocks;
		expect(TradebookWorkbook.safeParse(data).success).toBe(false);
	});

	it("rejects a numeric header", () => {
		const schema = tableSchema({ year: { type: "number" } });
		blockSchema(schema, "rules_table").properties.header.items = [{ type: "number", enum: [2025] }];
		expect(() => generateDirectory(schema)).toThrow(/headers must be strings/);
	});

	it("reads a generated table with omitted rows", async () => {
		const schema = tableSchema({ year: { type: "number" } });
		const { RulesTable } = await generate(schema);
		const table = { "@entity": "table", name: "rules_table", header: ["year"] };
		expect(RulesTable.parse(table)).toEqual({ ...table, rows: [] });
		expect(RulesTable.parse({ ...table, rows: null })).toEqual({ ...table, rows: [] });
	});

	function generateDirectory(...schemas: Record<string, any>[]) {
		const input = path.join(workDir, "input");
		fs.mkdirSync(input);
		schemas.forEach((schema, index) => fs.writeFileSync(path.join(input, `${index}.json`), JSON.stringify(schema)));
		ObjectGeneratorUtil.generateDirectory(input, workDir);
	}

	it("keeps workbook definitions separate when a directory contains conflicting sheets", async () => {
		const first = tableSchema({ status: { type: "string" } });
		const second = tableSchema({ amount: { type: "number" } });
		second.properties.name.enum = ["sales_workbook"];
		generateDirectory(first, second);
		const { RulesWorkbookUtil, SalesWorkbookUtil } = await import(path.join(workDir, "index.ts"));
		expect(RulesWorkbookUtil.create().sheets[0].blocks[0].header).toEqual(["status"]);
		expect(SalesWorkbookUtil.create().sheets[0].blocks[0].header).toEqual(["amount"]);
	});

	it("shares the same table when one workbook uses a reference and another defines it inline", async () => {
		const first = tableSchema({ id: { type: "number" } });
		const second = structuredClone(first);
		second.properties.name.enum = ["sales_workbook"];
		const blocks = second.properties.sheets.items.oneOf[0].properties.blocks.items.oneOf;
		second.definitions = { table: blocks[0] };
		blocks[0] = { $ref: "#/definitions/table" };
		generateDirectory(first, second);
		const { RulesWorkbookUtil, SalesWorkbookUtil } = await import(path.join(workDir, "index.ts"));
		expect(RulesWorkbookUtil.create().sheets).toEqual(SalesWorkbookUtil.create().sheets);
		expect(fs.readdirSync(path.join(workDir, "tables"), { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith("RulesTable.ts"))).toHaveLength(1);
	});

	it("leaves existing output intact when a batch fails", () => {
		const existing = path.join(workDir, "index.ts");
		fs.writeFileSync(existing, "previous");
		const invalid = listSchema({ headers: { type: "object" } });
		invalid.properties.name.enum = ["invalid_workbook"];
		expect(() => generateDirectory(tableSchema({ id: { type: "number" } }), invalid)).toThrow(/headers/);
		expect(fs.readFileSync(existing, "utf8")).toBe("previous");
		expect(fs.existsSync(path.join(workDir, "workbook"))).toBe(false);
	});

	it("validates array elements in table cells", async () => {
		const { RulesRow } = await generate(tableSchema({ tags: { type: "array", items: { type: "string", minLength: 2 } } }));
		expect(RulesRow.parse([["ab"]])).toEqual([["ab"]]);
		for (const value of [3, "a", null]) expect(RulesRow.safeParse([[value]]).success).toBe(false);
	});

	const ADDRESS = {
		type: ["object", "null"],
		properties: {
			city: { type: "string" },
			pin: { type: ["integer", "null"] },
			"floor-no": { type: "integer" },
			geo: { type: "object", properties: { lat: { type: "number" } }, required: ["lat"], additionalProperties: false },
		},
		required: ["city", "pin"],
		additionalProperties: false,
	};

	it("checks the keys of an object in a table cell", async () => {
		const { RulesRow } = await generate(tableSchema({ address: ADDRESS }));
		const accepts = (address: unknown) => RulesRow.safeParse([address]).success;

		expect(accepts(null)).toBe(true);
		expect(accepts({ city: "Pune", pin: null })).toBe(true);
		expect(accepts({ city: "Pune", pin: 411001, "floor-no": 2, geo: { lat: 18.5 } })).toBe(true);
		expect(accepts({ city: "Pune" })).toBe(false);
		expect(accepts({ city: null, pin: 1 })).toBe(false);
		expect(accepts({ city: "Pune", pin: "411001" })).toBe(false);
		expect(accepts({ city: "Pune", pin: 1, geo: {} })).toBe(false);
		expect(accepts({ city: "Pune", pin: 1, zone: 1 })).toBe(false);
	});

	it("keeps the keys that an object allows but does not list", async () => {
		const open = { type: "object", properties: { city: { type: "string" } }, required: ["city"] };
		const { RulesRow } = await generate(tableSchema({ any: open, numbers: { ...open, additionalProperties: { type: "number" } } }));
		const row = [{ city: "Pune", zone: ["x"] }, { city: "Pune", zone: 1 }];

		expect(RulesRow.parse(row)).toEqual(row);
		expect(RulesRow.safeParse([row[0], row[0]]).success).toBe(false);
	});

	it("checks the keys of each object in an array", async () => {
		const { RulesRow } = await generate(tableSchema({ addresses: { type: "array", items: { ...ADDRESS, type: "object" } } }));

		expect(RulesRow.safeParse([[{ city: "Pune", pin: 1 }]]).success).toBe(true);
		expect(RulesRow.safeParse([[{ city: "Pune", pin: 1 }, { pin: 1 }]]).success).toBe(false);
	});

	it("generates code that compiles for each type of a column", async () => {
		const types = ["string", "number", "integer", "boolean", "object", "array"];
		await generate(tableSchema({
			...Object.fromEntries(types.map((type) => [type, { type: [type, "null"] }])),
			...Object.fromEntries(types.map((type) => [`${type}_items`, { type: "array", items: { type } }])),
			address: ADDRESS,
			open_address: { ...ADDRESS, additionalProperties: true },
			addresses: { type: "array", items: ADDRESS },
		}));
		fs.writeFileSync(
			path.join(workDir, "usage.ts"),
			`import { TableUtil, Workbook } from "@in-org-quicko/sheet-core";
import { RulesRow, RulesRowUtil, RulesTableUtil } from "./index";

export function use(row: RulesRow, workbook: import("./index").RulesWorkbook): Workbook {
	const table = RulesTableUtil.create();
	TableUtil.addRow(table, row);
	const city: string | undefined = RulesRowUtil.getAddress(row)?.city;
	const pin: number | null | undefined = RulesRowUtil.getAddress(row)?.pin;
	const items: number[] = RulesRowUtil.getIntegerItems(row);
	RulesRowUtil.setAddress(row, { city: city ?? "Pune", pin: pin ?? items[0] });
	// @ts-expect-error The pin is a number
	RulesRowUtil.setAddress(row, { city: "Pune", pin: "411001" });
	return workbook;
}
`,
		);
		expect(compile()).toBe("");
	});

	it("rejects incomplete rows before adding or replacing them", async () => {
		const { OrdersTableUtil, OrdersRowUtil } = await generateOrders();
		const table = OrdersTableUtil.create();
		const row = OrdersRowUtil.create();
		expect(() => OrdersTableUtil.addRow(table, row)).toThrow();
		OrdersTableUtil.addRow(table, ["id", 2, true]);
		expect(() => OrdersTableUtil.replaceRow(table, 0, row)).toThrow();
		expect(table.rows).toEqual([["id", 2, true]]);
	});

	function generateOrders(): Promise<Record<string, any>> {
		return generate(JsonToSchemaGeneratorUtil.generate(ORDERS_JSON as any));
	}

	/** Paths of the problems that a generated schema finds in the given JSON. */
	function issuePaths(schema: any, json: unknown): string[] {
		const result = schema.safeParse(json);
		return result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));
	}

	/** A workbook JSON Schema with one table, whose columns have the given field schemas. */
	function tableSchema(columns: Record<string, Record<string, any>>): Record<string, any> {
		const schema = JsonToSchemaGeneratorUtil.generate({
			name: "rules_workbook",
			"@entity": "workbook",
			sheets: [{ name: "rules_sheet", "@entity": "sheet", blocks: [{ name: "rules_table", "@entity": "table", header: Object.keys(columns), rows: [] }] }],
		} as any);
		blockSchema(schema, "rules_table").properties.rows.items.items = Object.values(columns);
		return schema;
	}

	/** A workbook JSON Schema with one list, whose keys have the given field schemas. */
	function listSchema(keys: Record<string, Record<string, any>>): Record<string, any> {
		const schema = JsonToSchemaGeneratorUtil.generate({
			name: "rules_workbook",
			"@entity": "workbook",
			sheets: [{ name: "rules_sheet", "@entity": "sheet", blocks: [{ name: "rules_list", "@entity": "list", items: [] }] }],
		} as any);
		blockSchema(schema, "rules_list").properties.items.items = { type: "object", properties: keys, additionalProperties: false };
		return schema;
	}

	it.each([
		["an object", { type: "object" }],
		["an array of objects", { type: "array", items: { type: "object" } }],
		["an array of arrays", { type: "array", items: { type: "array" } }],
	])("refuses a list key whose value is %s", async (_kind, value) => {
		await expect(generate(listSchema({ address: value }))).rejects.toThrow(/"address".*"rules_list"/);
	});

	it("accepts an array of the given type as the value of a list key", async () => {
		const { RulesList, RulesListUtil } = await generate(listSchema({ languages: { type: "array", items: { type: "string" } } }));
		const list = RulesListUtil.create();
		RulesListUtil.addLanguages(list, ["en", "hi"]);

		expect(RulesListUtil.valueOfLanguages(list)).toEqual(["en", "hi"]);
		expect(issuePaths(RulesList, list)).toEqual([]);
		expect(issuePaths(RulesList, { ...list, items: [{ languages: ["en", 2] }] })).toEqual(["items.0.languages.1"]);
	});

	it("accepts an array of primitives for a list key that is an array with no item type", async () => {
		const { RulesList, RulesListUtil } = await generate(listSchema({ tags: { type: "array" } }));
		const list = RulesListUtil.create();
		RulesListUtil.addTags(list, ["first", 2, true, null]);

		expect(issuePaths(RulesList, list)).toEqual([]);
		expect(issuePaths(RulesList, { ...list, items: [{ tags: [{ text: "first" }] }] })).toEqual(["items.0.tags.0"]);
	});

	it("accepts only a primitive value for a list key that has no type", async () => {
		const { RulesList, RulesListUtil } = await generate(listSchema({ note: {} }));
		const list = RulesListUtil.create();
		RulesListUtil.addNote(list, "first");
		RulesListUtil.addNote(list, 2);

		expect(issuePaths(RulesList, list)).toEqual([]);
		expect(issuePaths(RulesList, { ...list, items: [{ note: { text: "first" } }] })).toEqual(["items.0.note"]);
	});

	it("accepts the workbook that the schema describes", async () => {
		const { OrdersWorkbook } = await generateOrders();

		expect(OrdersWorkbook.parse(ORDERS_JSON)).toEqual(ORDERS_JSON);
	});

	it("rejects a cell that does not have the type of its column", async () => {
		const { OrdersWorkbook } = await generateOrders();
		const json = structuredClone(ORDERS_JSON) as any;
		json.sheets[0].blocks[0].rows[0][1] = "250.5";

		expect(issuePaths(OrdersWorkbook, json)).toEqual(["sheets.0.blocks.0.rows.0.1"]);
	});

	it("rejects a row with a missing cell and a header with a different column", async () => {
		const { OrdersTable } = await generateOrders();
		const table = structuredClone(ORDERS_JSON.sheets[0].blocks[0]) as any;
		table.rows[0].pop();
		table.header[0] = "id";

		expect(issuePaths(OrdersTable, table).sort()).toEqual(["header.0", "rows.0"]);
	});

	it("rejects a list item with a key that the schema does not have, or with a value of a different type", async () => {
		const { SummaryList } = await generateOrders();
		const list = { ...ORDERS_JSON.sheets[0].blocks[1], items: [{ total_orders: 1 }, { unknown_key: 1 }, { generated_by: 2 }] };

		expect(issuePaths(SummaryList, list).map((issuePath) => issuePath.split(".").slice(0, 2).join("."))).toEqual(["items.1", "items.2"]);
	});

	it("rejects a sheet, a block or a workbook with a name that the schema does not have", async () => {
		const { OrdersWorkbook } = await generateOrders();
		const json = structuredClone(ORDERS_JSON) as any;
		json.sheets[0].blocks[0].name = "refunds_table";
		expect(issuePaths(OrdersWorkbook, json)).toEqual(["sheets.0.blocks.0.name"]);

		expect(issuePaths(OrdersWorkbook, { ...ORDERS_JSON, sheets: [{ ...ORDERS_JSON.sheets[0], name: "refunds_sheet" }] })).toEqual(["sheets.0.name"]);

		expect(issuePaths(OrdersWorkbook, { ...ORDERS_JSON, name: "refunds_workbook" })).toEqual(["name"]);
	});

	it("creates an empty workbook that has every sheet and block of the schema", async () => {
		const { OrdersWorkbook, OrdersWorkbookUtil } = await generateOrders();

		const workbook = OrdersWorkbookUtil.create();

		expect(OrdersWorkbook.parse(workbook)).toEqual(workbook);
		expect(workbook.sheets[0].blocks.map((block) => block.name)).toEqual(["orders_table", "summary_list"]);
		expect(workbook.sheets[0].blocks[0].header).toEqual(["order_id", "amount", "is_paid"]);
	});

	it("gets and adds the sheets of a workbook and the blocks of a sheet by name", async () => {
		const { OrdersWorkbook, OrdersWorkbookUtil, OrdersSheetUtil, OrdersTableUtil } = await generateOrders();
		const workbook = OrdersWorkbook.parse(ORDERS_JSON);

		const sheet = OrdersWorkbookUtil.getOrdersSheet(workbook);
		expect(OrdersSheetUtil.getOrdersTable(sheet).rows).toEqual([["ORD-1", 250.5, true]]);
		expect(OrdersSheetUtil.getSummaryList(sheet).name).toBe("summary_list");

		sheet.blocks = [];
		expect(OrdersSheetUtil.getOrdersTable(sheet)).toBeNull();
		const table = OrdersTableUtil.create();
		OrdersSheetUtil.addOrdersTable(sheet, table);
		expect(OrdersSheetUtil.getOrdersTable(sheet)).toBe(table);

		workbook.sheets = [];
		expect(OrdersWorkbookUtil.getOrdersSheet(workbook)).toBeNull();
		OrdersWorkbookUtil.addOrdersSheet(workbook, sheet);
		expect(OrdersWorkbookUtil.getOrdersSheet(workbook)).toBe(sheet);
	});

	it("gets, adds and replaces the rows of a table", async () => {
		const { OrdersTable, OrdersTableUtil } = await generateOrders();
		const table = OrdersTableUtil.create();

		OrdersTableUtil.addRow(table, ["ORD-1", 250.5, true]);
		OrdersTableUtil.addRow(table, ["ORD-2", 10, false]);
		OrdersTableUtil.replaceRow(table, 0, ["ORD-3", 5, true]);

		expect(OrdersTableUtil.getRow(table, 0)).toEqual(["ORD-3", 5, true]);
		expect(OrdersTable.parse(table).rows).toEqual([
			["ORD-3", 5, true],
			["ORD-2", 10, false],
		]);
		expect(() => OrdersTableUtil.getRow(table, 2)).toThrow(RangeError);
	});

	it("gets and sets the cells of a row by column name", async () => {
		const { OrdersRowUtil } = await generateOrders();
		const row = ["ORD-1", 250.5, true];

		expect(OrdersRowUtil.getOrderId(row)).toBe("ORD-1");
		expect(OrdersRowUtil.getAmount(row)).toBe(250.5);
		expect(OrdersRowUtil.getIsPaid(row)).toBe(true);

		OrdersRowUtil.setAmount(row, 300);
		expect(row).toEqual(["ORD-1", 300, true]);
	});

	it("adds the values of a list and gets them by key", async () => {
		const { SummaryList, SummaryListUtil } = await generateOrders();
		const list = SummaryListUtil.create();

		expect(SummaryListUtil.valueOfTotalOrders(list)).toBeUndefined();

		SummaryListUtil.addTotalOrders(list, 2);
		SummaryListUtil.addGeneratedBy(list, "system");

		expect(SummaryListUtil.valueOfTotalOrders(list)).toBe(2);
		expect(SummaryListUtil.valueOfGeneratedBy(list)).toBe("system");
		expect(SummaryList.parse(list).items).toEqual([{ total_orders: 2 }, { generated_by: "system" }]);
	});

	it("generates valid code for a column whose name is a reserved word or starts with a digit", async () => {
		const { RulesRowUtil } = await generate(tableSchema({ class: { type: "string" }, "1st_price": { type: "number" } }));
		const row = ["A", 1];

		RulesRowUtil.setClass(row, "B");
		RulesRowUtil.set1stPrice(row, 2);

		expect([RulesRowUtil.getClass(row), RulesRowUtil.get1stPrice(row)]).toEqual(["B", 2]);
	});

	it("generates valid code for a column whose name has a character that an identifier cannot have", async () => {
		const { RulesRowUtil } = await generate(tableSchema({ "@entity": { type: "string" }, "gst-rate": { type: "number" } }));
		const row = ["plan", 5];

		RulesRowUtil.setEntity(row, "order");
		RulesRowUtil.setGstRate(row, 18);

		expect([RulesRowUtil.getEntity(row), RulesRowUtil.getGstRate(row)]).toEqual(["order", 18]);
	});

	it("creates an empty row that the set methods fill", async () => {
		const { RulesRow, RulesRowUtil } = await generate(tableSchema({ code: { type: "string" }, price: { type: "number" } }));
		const row = RulesRowUtil.create();

		expect(row).toEqual([]);

		RulesRowUtil.setCode(row, "A");
		RulesRowUtil.setPrice(row, 2);

		expect(RulesRow.parse(row)).toEqual(["A", 2]);
	});

	it("applies the type and the rules of each field", async () => {
		const { RulesRow } = await generate(
			tableSchema({
				status: { type: "string", enum: ["paid", "unpaid"] },
				note: { type: ["string", "null"], maxLength: 5 },
				pan: { type: "string", pattern: "^[A-Z]{5}[0-9]{4}[A-Z]$" },
				quantity: { type: "integer", minimum: 1, maximum: 10 },
				tags: { type: "array" },
				details: { type: "object" },
			}),
		);
		const valid = ["paid", null, "ABCDE1234F", 5, ["new"], { source: "web" }];
		const rejected = (index: number, value: unknown) => issuePaths(RulesRow, Object.assign([...valid], { [index]: value }));

		expect(issuePaths(RulesRow, valid)).toEqual([]);
		expect(rejected(0, "refunded")).toEqual(["0"]);
		expect(rejected(1, "too long")).toEqual(["1"]);
		expect(rejected(2, "abcde1234f")).toEqual(["2"]);
		expect(rejected(3, 5.5)).toEqual(["3"]);
		expect(rejected(3, 0)).toEqual(["3"]);
		expect(rejected(3, 11)).toEqual(["3"]);
		expect(rejected(3, null)).toEqual(["3"]);
		expect(rejected(4, "new")).toEqual(["4"]);
		expect(rejected(5, ["web"])).toEqual(["5"]);
	});

	it("generates a block that more than one sheet uses only once", async () => {
		const block = ORDERS_JSON.sheets[0].blocks[0];
		const json = {
			name: "shared_workbook",
			"@entity": "workbook",
			sheets: [
				{ name: "first_sheet", "@entity": "sheet", blocks: [block] },
				{ name: "second_sheet", "@entity": "sheet", blocks: [block] },
			],
		};

		const { SharedWorkbook } = await generate(JsonToSchemaGeneratorUtil.generate(json as any));

		expect(SharedWorkbook.parse(json)).toEqual(json);
		expect(fs.existsSync(path.join(workDir, "tables", "common", "orders-table", "OrdersTable.ts"))).toBe(true);
		expect(fs.existsSync(path.join(workDir, "tables", "common", "orders-table", "OrdersRow.ts"))).toBe(true);
		expect(fs.existsSync(path.join(workDir, "tables", "orders-table"))).toBe(false);
	});

	it("generates code with typed accessors that compiles against @in-org-quicko/sheet-core", async () => {
		await generateOrders();
		fs.writeFileSync(
			path.join(workDir, "usage.ts"),
			`import { TableUtil } from "@in-org-quicko/sheet-core";
import { OrdersRow, OrdersRowUtil, OrdersSheetUtil, OrdersTableUtil, OrdersWorkbook, OrdersWorkbookUtil, SummaryListUtil } from "./index";

const workbook: OrdersWorkbook = OrdersWorkbook.parse({});
const sheet = OrdersWorkbookUtil.getOrdersSheet(workbook)!;
const table = OrdersSheetUtil.getOrdersTable(sheet)!;
const row: OrdersRow = OrdersTableUtil.getRow(table, 0);
TableUtil.addRow(table, ["ORD-2", 10, false]);

const draft = OrdersRowUtil.create();
// @ts-expect-error An empty row has no order ID yet.
const missing: string = OrdersRowUtil.getOrderId(draft);
OrdersRowUtil.setAmount(draft, 10);
OrdersTableUtil.addRow(table, draft);
export const orderId: string = OrdersRowUtil.getOrderId(row);
export const amount: number = OrdersRowUtil.getAmount(row);
export const isPaid: boolean = OrdersRowUtil.getIsPaid(row);
export const totalOrders: number | undefined = SummaryListUtil.valueOfTotalOrders(OrdersSheetUtil.getSummaryList(sheet)!);

// @ts-expect-error The amount is a number
OrdersRowUtil.setAmount(row, "10");
// @ts-expect-error The total is a number
SummaryListUtil.addTotalOrders(OrdersSheetUtil.getSummaryList(sheet)!, "2");
// @ts-expect-error A row needs one cell of the correct type for each column
TableUtil.addRow(table, ["ORD-3", "10"]);
`,
		);
		expect(compile()).toBe("");
	});

	/** Compiles the code in the work directory in strict mode, and returns the errors. */
	function compile(): string {
		const nodeModules = path.join(PACKAGE_DIR, "node_modules").replaceAll("\\", "/");
		fs.writeFileSync(
			path.join(workDir, "tsconfig.json"),
			JSON.stringify({
				compilerOptions: {
					target: "ES2022",
					module: "esnext",
					moduleResolution: "bundler",
					strict: true,
					skipLibCheck: true,
					noEmit: true,
					paths: { "@in-org-quicko/sheet-core": [SHEET_LIBRARY.replaceAll("\\", "/")], "*": [`${nodeModules}/*`] },
				},
				include: ["**/*.ts"],
			}),
		);

		const tsc = path.join(PACKAGE_DIR, "node_modules", "typescript-native", "bin", "tsc");
		const result = spawnSync(process.execPath, [tsc, "-p", workDir], { encoding: "utf-8" });
		return result.stdout || result.stderr || (result.status === 0 ? "" : `exit ${result.status}`);
	}
});
