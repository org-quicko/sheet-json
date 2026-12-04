import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { ExcelToSchemaGeneratorUtil, JsonToSchemaGeneratorUtil, ObjectGeneratorUtil, ZodObjectGeneratorUtil } from "../src/utils";

const PACKAGE_DIR = path.resolve(__dirname, "..");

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

/** Type-checks the TypeScript files in a directory against the packages installed here. */
function compile(dir: string): void {
	const nodeModules = path.join(PACKAGE_DIR, "node_modules").replaceAll("\\", "/");
	fs.writeFileSync(
		path.join(dir, "tsconfig.json"),
		JSON.stringify({
			compilerOptions: {
				target: "ES2022",
				module: "esnext",
				moduleResolution: "bundler",
				strict: true,
				noImplicitAny: false,
				experimentalDecorators: true,
				emitDecoratorMetadata: true,
				useDefineForClassFields: false,
				skipLibCheck: true,
				noEmit: true,
				paths: { "*": [`${nodeModules}/*`] },
				types: [`${nodeModules}/reflect-metadata`],
			},
			include: ["**/*.ts"],
		}),
	);
	const tsc = path.join(PACKAGE_DIR, "node_modules", "typescript-native", "bin", "tsc");
	execFileSync(process.execPath, [tsc, "-p", dir], { encoding: "utf-8" });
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
	function generateOrders(): void {
		ObjectGeneratorUtil.generate(JsonToSchemaGeneratorUtil.generate(ORDERS_JSON as any) as any, workDir);
	}

	it("writes one class per workbook, sheet, table, row and list", () => {
		generateOrders();

		for (const file of [
			"index.ts",
			"workbook/OrdersWorkbook.ts",
			"sheets/orders-sheet/OrdersSheet.ts",
			"tables/orders-table/OrdersTable.ts",
			"tables/orders-table/OrdersRow.ts",
			"lists/summary-list/SummaryList.ts",
		]) {
			expect(fs.existsSync(path.join(workDir, file)), file).toBe(true);
		}
	});

	it("names each class with Reflect metadata and extends the @org-quicko/sheet beans", () => {
		generateOrders();

		const table = read("tables", "orders-table", "OrdersTable.ts");
		expect(table).toContain("from '@org-quicko/sheet'");
		expect(table).toContain("@Reflect.metadata('name', 'orders_table')");
		expect(table).toContain("extends Table");
		expect(read("lists", "summary-list", "SummaryList.ts")).toContain("extends List");
	});

	it("adds typed accessors for each table column and list item", () => {
		generateOrders();

		const row = read("tables", "orders-table", "OrdersRow.ts");
		expect(row).toContain("getOrderId(): string");
		expect(row).toContain("getAmount(): number");
		expect(row).toContain("getIsPaid(): boolean");

		const list = read("lists", "summary-list", "SummaryList.ts");
		expect(list).toContain("valueOfTotalOrders(): number");
		expect(list).toContain("addGeneratedBy(generatedBy: string)");
	});

	it("generates code that compiles against the installed @org-quicko/sheet", () => {
		generateOrders();

		expect(() => compile(workDir)).not.toThrow();
	});
});

describe("ZodObjectGeneratorUtil", () => {
	// Inside the package, so the generated imports resolve from its node_modules when the test loads them.
	let zodDir: string;

	beforeEach(() => {
		zodDir = fs.mkdtempSync(path.join(PACKAGE_DIR, ".zod-generated-"));
	});

	afterEach(() => {
		fs.rmSync(zodDir, { recursive: true, force: true });
	});

	async function generateOrders(): Promise<Record<string, any>> {
		ZodObjectGeneratorUtil.generate(JsonToSchemaGeneratorUtil.generate(ORDERS_JSON as any) as any, zodDir);
		return import(path.join(zodDir, "index.ts"));
	}

	it("writes the beans in the same files as the classes, without mixins", async () => {
		await generateOrders();

		for (const file of ["workbook/OrdersWorkbook.ts", "sheets/orders-sheet/OrdersSheet.ts", "tables/orders-table/OrdersTable.ts", "tables/orders-table/OrdersRow.ts", "lists/summary-list/SummaryList.ts"]) {
			expect(fs.existsSync(path.join(zodDir, file)), file).toBe(true);
		}
		expect(fs.existsSync(path.join(zodDir, "mixins"))).toBe(false);
	});

	it("generates beans that accept the workbook JSON they came from", async () => {
		const { OrdersWorkbook } = await generateOrders();

		expect(OrdersWorkbook.parse(ORDERS_JSON)).toEqual(ORDERS_JSON);
	});

	it("generates beans that reject a cell of the wrong type and name its path", async () => {
		const { OrdersWorkbook } = await generateOrders();
		const json = structuredClone(ORDERS_JSON);
		(json.sheets[0].blocks[0].rows as unknown[][])[0][1] = "free";

		const result = OrdersWorkbook.safeParse(json);

		expect(result.success).toBe(false);
		expect(result.error.issues[0].path).toEqual(["sheets", 0, "blocks", 0, "rows", 0, 1]);
	});

	it("generates row and item accessors with the same names as the class methods", async () => {
		const { OrdersRow, SummaryItem, OrdersWorkbook } = await generateOrders();
		const list = OrdersWorkbook.parse(ORDERS_JSON).sheets[0].blocks[1];

		expect(OrdersRow.getAmount(["ORD-1", 250.5, true])).toBe(250.5);
		expect(SummaryItem.valueOfTotalOrders(list)).toBe(1);
	});

	it("generates a util per bean with the typed methods of the generated classes", async () => {
		const { OrdersWorkbook, OrdersWorkbookUtil, OrdersSheetUtil, OrdersTableUtil, SummaryListUtil } = await generateOrders();
		const workbook = OrdersWorkbook.parse(ORDERS_JSON);

		const sheet = OrdersWorkbookUtil.getOrdersSheet(workbook);
		const table = OrdersSheetUtil.getOrdersTable(sheet);
		const list = OrdersSheetUtil.getSummaryList(sheet);

		expect(OrdersTableUtil.getRow(table, 0)).toEqual(["ORD-1", 250.5, true]);
		expect(SummaryListUtil.valueOfGeneratedBy(list)).toBe("system");
		expect(OrdersTableUtil.addRow(table, ["ORD-2", 10, false]).rows).toHaveLength(2);
		expect(SummaryListUtil.valueOfTotalOrders(SummaryListUtil.addTotalOrders({ ...list, items: [] }, 5))).toBe(5);
		expect(OrdersWorkbookUtil.addOrdersSheet(workbook, sheet).sheets).toHaveLength(2);
		expect(workbook).toEqual(ORDERS_JSON);
	});

	it("limits string enums and allows null for nullable fields from an Excel definition", async () => {
		const file = writeExcelDefinition([
			["orders_table"],
			["field", "null_allowed", "type", "enum"],
			["status", "No", "string", "paid,unpaid"],
			["amount", "Yes", "number"],
		]);
		ZodObjectGeneratorUtil.generate(ExcelToSchemaGeneratorUtil.generate(file) as any, zodDir);
		const { OrdersRow } = await import(path.join(zodDir, "index.ts"));

		expect(OrdersRow.schema.safeParse(["paid", null]).success).toBe(true);
		expect(OrdersRow.schema.safeParse(["refunded", 10]).success).toBe(false);
	});

	it("generates code that compiles against the installed @org-quicko/sheet/zod", async () => {
		await generateOrders();

		expect(() => compile(zodDir)).not.toThrow();
	});
});
