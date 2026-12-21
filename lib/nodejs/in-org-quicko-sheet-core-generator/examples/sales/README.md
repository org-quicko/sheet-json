# Sales workbook example

This example shows the three steps from a sample workbook to typed code.

| Path | Contents |
|---|---|
| `input/sales_workbook.json` | A sample sheet-json workbook with one table and one list. |
| `schema/sales_workbook.schema.json` | The JSON Schema that `json-to-schema` makes from the sample. |
| `generated/` | The zod beans and util classes that `schema-to-objects` makes from the schema. Do not edit these files. |
| `demo.ts` | Code that uses the generated beans and util classes. |

## Generate the files again

Build the generator, then run the two commands from this folder:

```bash
npm run build
cd examples/sales
node ../../dist/commands/json-to-schema.cjs --input input --output schema
node ../../dist/commands/schema-to-object.cjs --input schema --output generated
```

In your project, install `@in-org-quicko/sheet-core-generator` and use the `json-to-schema` and `schema-to-objects` commands.

## What the generator writes

- `SalesWorkbook`, `SummarySheet`, `OrdersTable`, `OrdersRow` and `TotalsList`. Each is a zod schema and a TypeScript type with the same name.
- `SalesWorkbookUtil`, `SummarySheetUtil`, `OrdersTableUtil`, `OrdersRowUtil` and `TotalsListUtil`. Each has static methods that take the object as the first parameter.

```ts
const workbook = SalesWorkbook.parse(json);

const sheet = SalesWorkbookUtil.getSummarySheet(workbook)!;
const table = SummarySheetUtil.getOrdersTable(sheet)!;

const row = OrdersTableUtil.getRow(table, 0);
OrdersRowUtil.getAmount(row); // 250.5
OrdersRowUtil.setIsPaid(row, true);

const totals = SummarySheetUtil.getTotalsList(sheet)!;
TotalsListUtil.valueOfCurrency(totals); // "INR"
```

`demo.ts` has the full code. The test `tests/example.test.ts` runs it, and makes sure that the files in `schema/` and `generated/` are what the generator writes.
