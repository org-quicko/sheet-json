import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { settleOrders, xlsxTabs } from "../examples/sales/demo";
import { JsonToSchemaGeneratorUtil, ObjectGeneratorUtil } from "../src/utils";

const EXAMPLE_DIR = path.resolve(__dirname, "..", "examples", "sales");

function readJson(...segments: string[]): any {
	return JSON.parse(fs.readFileSync(path.join(EXAMPLE_DIR, ...segments), "utf-8"));
}

/** The path and the contents of each file in a directory, sorted by path. */
function readFiles(directory: string): [string, string][] {
	return (fs.readdirSync(directory, { recursive: true }) as string[])
		.filter((file) => fs.statSync(path.join(directory, file)).isFile())
		.sort()
		.map((file) => [file.replaceAll("\\", "/"), fs.readFileSync(path.join(directory, file), "utf-8")]);
}

describe("sales example", () => {
	let workDir: string;

	beforeEach(() => {
		workDir = fs.mkdtempSync(path.join(__dirname, ".generated-"));
	});

	afterEach(() => {
		fs.rmSync(workDir, { recursive: true, force: true });
	});

	it("has the schema that the generator makes from the input", () => {
		const schema = JsonToSchemaGeneratorUtil.generate(readJson("input", "sales_workbook.json"));

		expect(readJson("schema", "sales_workbook.schema.json")).toEqual(schema);
	});

	it("has the code that the generator makes from the schema", () => {
		ObjectGeneratorUtil.generate(readJson("schema", "sales_workbook.schema.json"), workDir);

		expect(readFiles(path.join(EXAMPLE_DIR, "generated"))).toEqual(readFiles(workDir));
	});

	it("marks each order as paid and adds the totals", () => {
		const input = readJson("input", "sales_workbook.json");

		const [sheet] = settleOrders(input).sheets;

		expect(sheet.blocks).toEqual([
			{
				...input.sheets[0].blocks[0],
				rows: [
					["ORD-1", "Asha", 250.5, true, 1767225600000],
					["ORD-2", "Ravi", 120, true, 1767312000000],
				],
			},
			{ ...input.sheets[0].blocks[1], items: [{ total_orders: 2 }, { total_amount: 370.5 }, { currency: "INR" }] },
		]);
	});

	it("rejects a workbook that does not match the schema", () => {
		const input = readJson("input", "sales_workbook.json");
		input.sheets[0].blocks[0].rows[0][2] = "250.5";

		expect(() => settleOrders(input)).toThrow();
	});

	it("gives a workbook that the generic utils convert to XLSX", () => {
		expect(xlsxTabs(settleOrders(readJson("input", "sales_workbook.json")))).toEqual(["summary_sheet"]);
	});
});
