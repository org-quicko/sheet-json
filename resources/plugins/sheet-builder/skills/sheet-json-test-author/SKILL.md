---
name: sheet-json-test-author
description: Write tests that feed sheet-json in and assert sheet-json out (golden-file comparison, row-level assertions, validation failures) for TypeScript (vitest or jest) and Java (JUnit). Use when someone wants tests for code that reads, transforms or produces sheet-json workbooks.
---

# Write tests with sheet-json input and output

Load `sheet-json-format` first. This skill writes tests for code under test that takes a workbook (`*.data.json`) and returns or writes a workbook. Fixtures come from `sheet-json-synthesize`. Typed classes come from `sheet-json-schema-to-code`.

## 1. Learn what is under test

Read the code and the project before writing anything:

- Which function, service or endpoint takes a workbook, and which returns one? Is the input a file, a JSON string or a typed object?
- Which schemas describe the input and the output? Find the `*.schema.json` files with `file_list` (`mcp__sheet-tools__file_list`) or by searching the repo.
- Language and runner: `package.json` (vitest or jest) or `pom.xml` (JUnit 5). Follow the folder layout, naming and style of the tests that already exist. Do not add a second runner.
- Are typed classes generated? If not, and the person wants typed access, run `sheet-json-schema-to-code` first.

Ask only what the code and schemas do not answer, such as which behaviors matter most.

## 2. Get fixtures

Use `sheet-json-synthesize` for inputs. Ask for:

- `happy` for the main path,
- `edge` for empty tables, nulls and limits,
- `invalid` files, one per fault, for rejection tests.

Store them in the test resources folder (`test/fixtures/`, `src/test/resources/fixtures/`). Fixtures are committed and never regenerated in a test run.

## 3. Build the expected output

The expected workbook is the thing under test's contract, so it must not come from the code under test. Instead:

1. Make an empty workbook from the output schema: `workbook_create` with `schema_file` set to the output schema.
2. Fill it by hand from the rules in the requirements, with `workbook_add_rows` and `workbook_add_items`, passing `schema_file` so values are typed and checked.
3. Check it with `workbook_validate`. It must report `problemCount: 0`.
4. `file_save_as` it with `to` set to the absolute path of `<case>.expected.data.json` in the fixtures folder. Over stdio the server declines writes outside the workspace unless it was started with `--yes`. If it is declined, tell the person and give them the `cp` command from the workspace file instead.

Compute totals and derived columns yourself, from the input rows, and double-check them. Do not paste the program's output into the expected file and call it a test. If the person asks for snapshot tests, say plainly that a snapshot only proves nothing changed, and keep at least one hand-built expectation.

To look up a value while building expectations, `workbook_read_block` and `workbook_find` (`query`, `mode`, `sheet`, `block`, `column`) show cells and their zero-based row or item index.

## 4. Pick the assertions

| Test | What it asserts |
|---|---|
| Golden file | The output workbook equals `<case>.expected.data.json`, compared by sheet, block and row, ignoring object key order |
| Row-level | One row or item: `getSellValue()` is `81250.5`, the `summary_list` item `total_gain` is `11050` |
| Shape | Sheets and blocks exist in the expected order, headers match, row counts match |
| Schema conformance | The output validates against the output schema (no problems) |
| Rejection | An invalid fixture is rejected, or reported, at the planted location (sheet, block, row, column) |
| Round trip | Input to xlsx and back to the same JSON, when the code under test exports or imports xlsx |
| Edge | An empty table gives an empty table, `null` cells stay `null`, never `""` or a missing cell |

Prefer a few meaningful golden files plus targeted row assertions over many large snapshots. Name tests for the behavior (`rejects trades with a negative quantity`), not for the function.

## 5. Write the tests

### TypeScript (vitest or jest)

Put a small helper next to the tests. It compares the data and reports the first difference with its place, which is far easier to read than a big object diff:

```ts
// test/support/expect-workbook.ts
import { readFileSync } from 'node:fs'
import { expect } from 'vitest' // or: import { expect } from '@jest/globals'

export const loadFixture = (name: string) =>
  JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'))

/** Compare two workbooks sheet by sheet, block by block, row by row. Key order does not matter. */
export function expectWorkbook(actual: any, expected: any): void {
  expect(actual.name).toBe(expected.name)
  expect(actual.sheets.map((s: any) => s.name)).toEqual(expected.sheets.map((s: any) => s.name))
  expected.sheets.forEach((sheet: any, i: number) => {
    const got = actual.sheets[i]
    expect(got.blocks.map((b: any) => b.name), `blocks of ${sheet.name}`).toEqual(sheet.blocks.map((b: any) => b.name))
    sheet.blocks.forEach((block: any, j: number) => {
      const gotBlock = got.blocks[j]
      const where = `${sheet.name}/${block.name}`
      if (block['@entity'] === 'table') {
        expect(gotBlock.header, `${where} header`).toEqual(block.header)
        expect(gotBlock.rows.length, `${where} row count`).toBe(block.rows.length)
        block.rows.forEach((row: unknown[], r: number) => expect(gotBlock.rows[r], `${where} row ${r}`).toEqual(row))
      } else {
        expect(gotBlock.items, `${where} items`).toEqual(block.items)
      }
    })
  })
}
```

The `expect(value, message)` form is vitest. Jest's `expect` takes one argument, so with jest drop the message arguments or use `jest-expect-message`.

Use it:

```ts
it('computes capital gains for the happy path', () => {
  const output = computeGains(loadFixture('trades.happy.data.json'))
  expectWorkbook(output, loadFixture('gains.happy.expected.data.json'))
})
```

If the code works on generated zod beans, build the input with `OrdersWorkbook.parse(json)`, call the code, assert with the generated row and item accessors (such as `OrdersRowUtil.getAmount(row)` and `SummaryListUtil.getTotalGain(list)`), and compare the plain JSON output with the golden file. Confirm the exact bean and accessor names against the generated files first, since they follow the schema.

For rejection tests, assert the failure the code reports. If the code has no validator of its own, `workbook_validate` is the model of what to expect, but the test has to call the project's code, not the MCP server.

### Java (JUnit 5)

`JsonNode` equality ignores object key order and compares numbers and arrays exactly, which is what a golden test needs:

```java
class GainsTest {
  private static final ObjectMapper MAPPER = new ObjectMapper();

  private static JsonNode fixture(String name) throws IOException {
    try (InputStream in = GainsTest.class.getResourceAsStream("/fixtures/" + name)) {
      return MAPPER.readTree(in);
    }
  }

  @Test
  void computesGainsForTheHappyPath() throws Exception {
    JsonNode actual = MAPPER.valueToTree(service.compute(fixture("trades.happy.data.json")));
    assertEquals(fixture("gains.happy.expected.data.json"), actual);
  }
}
```

For row-level tests, read the workbook with the library's mapper (`in.org.quicko.sheet.mapper.JsonMapper`) into the generated class and assert with its typed getters. Compare decimals with `BigDecimal.compareTo` or `assertEquals(new BigDecimal("81250.50"), ...)`, never `double`. Follow the repo's existing assertion library (AssertJ, Hamcrest) if it has one.

## 6. Run and judge

Run the new tests with the project's own command (`npm test -- <file>`, `mvn -Dtest=GainsTest test`). Then:

- They should pass against correct code. If a golden test fails, read the diff and decide whether the code or the expectation is wrong. Do not edit the expectation just to turn it green. Check it against the requirements.
- Prove the tests can fail: break one value in the code or in the expected file, see the failure message name the sheet, block and row, then restore it.
- Run `workbook_validate` once more on every committed fixture and expected file so a hand-edit has not drifted from its schema.

## 7. Report

List the test files, the fixtures and expected files added, what each test proves, and anything you could not cover. Say if a snapshot is the only expectation for something.

## Do not

- Do not generate fixtures or expected data inside the test run from the code under test.
- Do not compare serialized strings. Key order and whitespace make that fragile. Compare parsed JSON.
- Do not edit generated classes to make a test pass.
- Do not treat `""` and `null` as the same. An empty cell is `null`.
