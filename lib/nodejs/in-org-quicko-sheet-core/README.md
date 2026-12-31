# sheet
TypeScript toolkit with zod schemas for the sheet-json format, a spreadsheet-like data structure, and related utilities for modern internet applications.

## Why?

- **Data Portability**: JSON is a lightweight and language-independent format. Using JSON to represent spreadsheet data allows easy sharing, exporting, or transforming data across different platforms.
- **Interoperability**: Applications or APIs that need to handle spreadsheet data programmatically can leverage this format to process data from various sources.
- **Automation**: Sheet JSON allows for easy automation and manipulation of complex data structures (such as large tradebooks or reports) by transforming or merging data without manual spreadsheet manipulation.
- **Standardized Structure**: This ensures that the data layout (headers, rows) and any metadata (sheet names, discriminators) are clearly defined and accessible in a programmatic manner.

## 📦 Installation

```bash
npm install @in-org-quicko/sheet-core zod
```

`zod` is a peer dependency. `@in-org-quicko/sheet-core` 1 uses `@in-org-quicko/core` 1. Use `z.json()` to validate JSON values.

## Usage

A workbook is plain JSON. Each bean (`Workbook`, `Sheet`, `Table`, `List`, `Item`) is a zod schema and a TypeScript type with the same name. The util classes have the methods of the 2.x classes, with the object as the first parameter.

```ts
import { ItemUtil, List, ListUtil, SheetUtil, Table, TableUtil, Workbook, WorkbookConverter, WorkbookUtil } from "@in-org-quicko/sheet-core";

// Throws a ZodError if the JSON is not a valid workbook. Use safeParse to get the problems as data.
const workbook: Workbook = Workbook.parse(json);

const sheet = WorkbookUtil.getSheet(workbook, "orders_sheet")!;

const table = SheetUtil.getBlock(sheet, "orders_table") as Table;
TableUtil.addRow(table, ["ORD-2", 120, false]);
TableUtil.getRow(table, 0); // a copy of the first row

const list = SheetUtil.getBlock(sheet, "summary_list") as List;
ListUtil.addItem(list, ItemUtil.create("total_orders", 2));
ItemUtil.getValue(ListUtil.getItem(list, "total_orders")!); // 2

const xlsx = new WorkbookConverter().toXlsx(workbook); // a SheetJS workbook
```

To get beans and typed getters and setters for one workbook, use [`@in-org-quicko/sheet-generator`](../in-org-quicko-sheet-generator/).

## Migrate from `@org-quicko/sheet` 2.x

Version 1 of the new package replaces the `class-transformer` and `class-validator` classes with zod. Use strings for all table headers.

| Legacy 2.x | New 1.x |
|---|---|
| `plainToInstance(Workbook, json)` and `validate(...)` | `Workbook.parse(json)` |
| `instanceToPlain(workbook)` | The workbook is plain JSON already |
| `new Workbook()`, `new Table()` on a class with `@Reflect.metadata('name', ...)` | `WorkbookUtil.create(name)`, `TableUtil.create(name)` |
| `workbook.getSheet(name)`, `addSheet(sheet)`, `replaceSheet(sheet)`, `removeSheet(name)` | `WorkbookUtil.getSheet(workbook, name)`, `addSheet(workbook, sheet)`, `replaceSheet(workbook, sheet)`, `removeSheet(workbook, name)` |
| `sheet.getBlock(name)`, `addBlock(block)`, `replaceBlock(block)`, `removeBlock(name)` | `SheetUtil.getBlock(sheet, name)`, `addBlock(sheet, block)`, `replaceBlock(sheet, block)`, `removeBlock(sheet, name)` |
| `column.getColumnHeader()` | `column[0]` |
| `table.getRow(i)`, `addRow(row)`, `replaceRow(i, row)`, `removeRow(i)`, `getColumns()` | `TableUtil.getRow(table, i)`, `addRow(table, row)`, `replaceRow(table, i, row)`, `removeRow(table, i)`, `getColumns(table)` |
| `list.getItem(key)`, `addItem(item)`, `replaceItem(item)`, `removeItem(key)` | `ListUtil.getItem(list, key)`, `addItem(list, item)`, `replaceItem(list, item)`, `removeItem(list, key)` |
| `new Item(key, value)`, `item.getKey()`, `item.getValue()` | `ItemUtil.create(key, value)`, `ItemUtil.getKey(item)`, `ItemUtil.getValue(item)` |
| `getName()`, `getEntity()`, `getMetadata()` | The `name`, `@entity` and `metadata` properties |

The value of an item is now an `ItemValue`: a string, a number, a boolean, `null`, or an array of strings, numbers, booleans and `null`. `undefined` is not a valid value. Use `null` for an item with no value. `Item` rejects an object as a value, and an array that contains an object or an array.
| `Workbook.fromXlsx(buffer)`, `Workbook.toXlsx(workbook)` | `new WorkbookConverter().toWorkbook(buffer)`, `new WorkbookConverter().toXlsx(workbook)` |

`reflect-metadata` and the `experimentalDecorators` and `emitDecoratorMetadata` compiler options are not necessary. The `Row` and `Column` classes are removed, and there is no bean in their place. A row is an array of cells, and a column from `getColumns` is an array with the column name first.
