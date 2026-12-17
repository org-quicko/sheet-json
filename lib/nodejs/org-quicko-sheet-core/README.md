# @org-quicko/sheet

TypeScript toolkit with [zod](https://zod.dev) schemas and utils for spreadsheet-like workbook JSON.

A workbook has sheets. A sheet has blocks. A block is a table or a list. All data is plain JSON. You can send it from a server to a browser as it is.

## Why?

- **Data portability**: JSON is a light format that all languages can read. You can share, export and change spreadsheet data on different platforms.
- **Interoperability**: Applications and APIs can process spreadsheet data from different sources in one format.
- **Automation**: You can change and merge large reports in code. You do not have to edit a spreadsheet manually.
- **Standard structure**: Each workbook, sheet and block has a name. Each table has a header. Code can find each part by its name.

## Installation

```bash
npm install @org-quicko/sheet zod
```

- `zod` `^4.1` is a required peer dependency.
- The package needs Node.js 22 or later.
- All exports come from the root entry point, `@org-quicko/sheet`.

## Beans

Each bean is a zod schema and a TypeScript type with the same name. `Table.parse(json)` returns a `Table`.

| Bean | Accepts |
|---|---|
| `BaseObject` | The keys of all workbooks, sheets and blocks: `@entity`, `name`, `id`, `metadata`, and the keys of the core `BaseObject` |
| `Workbook` | `@entity: "workbook"` and `sheets` |
| `Sheet` | `@entity: "sheet"` and `blocks` |
| `Block` | A `Table` or a `List`. `@entity` selects the schema. |
| `Table` | `@entity: "table"`, `header` and `rows` |
| `List` | `@entity: "list"` and `items` |
| `Row` | One table row: a JSON array |
| `Item` | One list item: a JSON object with one key |

Use Zod to add rules for a specific table. You can also [generate the schemas and accessors](docs/guides/generated-beans.mdx).

```typescript
import { z } from "zod";
import { Table, TableUtils } from "@org-quicko/sheet";

const PaymentRow = z.tuple([z.string(), z.number(), z.number().nullable()]);
const PaymentTable = Table.extend({
    name: z.literal("payment_table"),
    rows: z.array(PaymentRow),
});
type PaymentTable = z.infer<typeof PaymentTable>;

const payments = PaymentTable.parse({
    "@entity": "table",
    name: "payment_table",
    header: ["reference", "amount", "paid_epoch"],
    rows: [["PAY-1", 150, null]],
});
const row = PaymentRow.parse(TableUtils.getRow(payments, 0));
row[1] = 175;
TableUtils.replaceRow(payments, 0, row);
```

The amount in the first row of `payments` is now 175.

## Utils

`WorkbookUtils`, `SheetUtils`, `TableUtils` and `ListUtils` read and change plain JSON.

- Write methods change the object in place and return `void`. Read arrays and their lengths directly, for example `table.rows.length`.
- Sheet, block and item names match without regard to case.

```typescript
import { SheetUtils, WorkbookUtils } from "@org-quicko/sheet";

const sheet = WorkbookUtils.getSheet(workbook, "summary_sheet")!; // null if missing
const table = SheetUtils.getBlock<PaymentTable>(sheet, "payment_table")!;
TableUtils.getRow(table, 0)[1] = 175;
// The workbook now contains the new amount.
```

`NameUtils` has the name rules that the beans use, such as `NameUtils.isSameName(a, b)`.

## XLSX files

`WorkbookConverter` reads an XLSX file into a plain-JSON `Workbook` and writes a `Workbook` to a SheetJS workbook.

```typescript
import { readFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { WorkbookConverter } from "@org-quicko/sheet";

const converter = new WorkbookConverter();

const workbook = converter.toWorkbook(readFileSync("report.xlsx")); // plain JSON
const report = ReportWorkbook.parse(workbook); // check it with your schema

XLSX.writeFile(converter.toXlsx(report), "copy.xlsx");
```

- `toWorkbook(buffer, name?)` uses `name` as the workbook name. If you do not supply it, it uses the file title, then `"workbook"`.
- Each block starts after a blank line. The first cell of a block is its name.
- A block with a name that ends in `list` (any case) is a list. All other blocks are tables.
- In a column or key with `epoch` in its name, the converter writes epoch milliseconds as ISO dates in Asia/Kolkata. It reads ISO dates back as epoch milliseconds.
- In other table columns, the converter reads `MM/dd/yyyy` text as epoch milliseconds at midnight in Asia/Kolkata.
- The XLSX sheet name is the part of the sheet name after the last period. It keeps the last 31 characters.

## Generated beans

Write a JSON Schema for your workbook. Then use `schema-to-objects` of `@org-quicko/sheet-generator` v3 to generate the beans:

```bash
schema-to-objects --input <schema-file-or-directory> --output <output-directory>
```

The generator writes one zod bean for each workbook, sheet, table, row and list. It also writes a util for each bean, such as `SalesWorkbookUtil.getSummarySheet(workbook)` and `OrdersTableUtil.addRow(table, row)`.

## Migrate from 2.x

Version 3 removes the classes. It has only zod beans and utils.

| 2.x | 3.x |
|---|---|
| Classes `Workbook`, `Sheet`, `Table`, `List`, `Item`, `Row`, `Column` | Zod beans with the same names, and the utils. There is no `Column` bean. Use `TableUtils.getColumns(table)`. |
| `table.getRow(0)`, `sheet.getBlock("payment_table")` | `TableUtils.getRow(table, 0)`, `SheetUtils.getBlock(sheet, "payment_table")` |
| `plainToInstance(Workbook, json)` | `Workbook.parse(json)` |
| `@org-quicko/sheet/beans` | Removed |
| `new WorkbookConverter().toWorkbook(buffer, Class)` | `new WorkbookConverter().toWorkbook(buffer, name?)`. It returns plain JSON. |
| `Workbook.fromXlsx(buffer)`, `Workbook.toXlsx(workbook)` | `new WorkbookConverter().toWorkbook(buffer)`, `new WorkbookConverter().toXlsx(workbook)` |
| `SheetJsonEntityType` | The `@entity` text values: `"workbook"`, `"sheet"`, `"table"`, `"list"` |
| `reflect-metadata`, `class-transformer`, `class-validator` | Not necessary. Install `zod`. |

Do these steps:

1. Install `zod` `^4.1`.
2. Remove `reflect-metadata`, `class-transformer` and `class-validator` if no other code uses them.
3. Remove the decorator options `experimentalDecorators` and `emitDecoratorMetadata` from `tsconfig.json` if no other code uses them.
4. Change each import from `@org-quicko/sheet/beans` to `@org-quicko/sheet`.
5. Generate your beans again with `@org-quicko/sheet-generator` v3.
6. Change each method call on a class to a call on a util or a generated util.

## Documentation

See the [docs](docs/) folder for the full guides and the API reference.
