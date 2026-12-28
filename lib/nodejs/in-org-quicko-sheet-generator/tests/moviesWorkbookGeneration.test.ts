import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import input from "../examples/moviespace/input/movies_workbook.json";
import schema from "../examples/moviespace/schema/movies_workbook.schema.json";
import { MoviesWorkbook } from "../examples/moviespace/generated";
import { ObjectGeneratorUtil } from "../src/utils";

/** The path and the contents of each file in a directory, sorted by path. */
function readFiles(directory: string): [string, string][] {
	return (fs.readdirSync(directory, { recursive: true }) as string[])
		.filter((file) => fs.statSync(path.join(directory, file)).isFile())
		.sort()
		.map((file) => [file.replaceAll("\\", "/"), fs.readFileSync(path.join(directory, file), "utf-8")]);
}

describe("MovieSpace workbook generation", () => {
	const directory = path.resolve(__dirname, "../examples/moviespace");
	let workDir: string;

	beforeEach(() => {
		workDir = fs.mkdtempSync(path.join(__dirname, ".generated-"));
	});

	afterEach(() => {
		fs.rmSync(workDir, { recursive: true, force: true });
	});

	it("has an input that the generated code reads without a change", () => {
		expect(MoviesWorkbook.parse(input)).toEqual(input);
	});

	it("has the code that the generator makes from the schema", () => {
		ObjectGeneratorUtil.generate(schema, workDir);

		expect(readFiles(path.join(directory, "generated"))).toEqual(readFiles(workDir));
	});
});
