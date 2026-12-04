# sheet-generator

A command-line tool which provides a simple workflow to generate TypeScript objects from JSON schemas. Using this generator, you can generate [sheet objects](https://github.com/org-quicko/sheet-js) and use them in your projects.

### Overview
- This tool automates the generation of sheet objects, thus reducing manual model maintenance and ensuring consistency across your codebase.
- Reads JSON schemas that define fields, validations, and relationships.
- Outputs TypeScript classes from these schemas, complete with decorators.

### Installation
```bash
npm install @org-quicko/sheet-generator
```

##### Prerequisites
- Node.js: v22.12.0 or higher

### Configuration and setup

- Add the following script to your package.json:
```json
{ 
  "scripts": {
    "generate": "schema-to-objects --input <path-to-directory-or-file-having json-schema> --output <path-to-directory-for-generating-objects>"
  }
}
```

### A typical workflow
- Define your model in a JSON schema describing your data structures (sheets, rows, columns, etc.) and put that schema in your codebase in an appropriate folder.

- Now you can generate TypeScript classes from the JSON schema:
```bash
npm run generate
```

TypeScript classes will be generated in your output path. Now you can import the generated classes into your project as needed.

Ensure your IDE recognizes the generated objects directory as part of your project's source paths to seamlessly integrate the generated classes.

### Available commands

- `excel-to-schema`
    - Generates a JSON schema from a specified Excel file
    - Alias: `e2s`
```bash
excel-to-schema --input <path-to-excel-file-or-directory> --output <path-to-output-directory>
```

- `json-to-schema`
    - Generates a JSON Schema from a specified JSON file.
    - Alias: `j2s`
```bash
json-to-schema --input <path-to-json-file-or-directory> --output <path-to-output-directory>
```
- `schema-to-objects`
    - Generates TypeScript classes from a specified JSON Schema file.
    - Alias: `s2o`
    - Use `--target zod` to generate zod beans for `@org-quicko/sheet/zod` in place of classes. The default is `--target class`.
```bash
schema-to-objects --input <path-to-schema-file-or-directory> --output <path-to-output-directory> [--target class|zod]
```

### Zod beans

With `--target zod`, the generator writes zod beans in the same folders and with the same names as the classes, but without mixins. Each bean is a zod schema and a type with the same name. Install `zod` (4.x) next to `@org-quicko/sheet` (2.1.0 or later) to use them.

Next to each bean, the generator writes a util with the typed methods of the generated class. Each method takes the JSON as its first argument and returns a new object:

| Util | Methods |
|---|---|
| `OrdersWorkbookUtil` | `getOrdersSheet(workbook)`, `addOrdersSheet(workbook, sheet)` for each sheet |
| `OrdersSheetUtil` | `getOrdersTable(sheet)`, `addOrdersTable(sheet, table)` for each block |
| `OrdersTableUtil` | `getRow(table, index)`, `addRow(table, row)`, `replaceRow(table, index, row)` |
| `SummaryListUtil` | `valueOfTotalOrders(list)`, `addTotalOrders(list, value)` for each item key |

The `get` methods of a workbook or sheet util return `null` if the sheet or block is missing.

```typescript
import { OrdersRow, OrdersSheetUtil, OrdersTableUtil, OrdersWorkbook, OrdersWorkbookUtil } from "./generated";

const workbook = OrdersWorkbook.parse(json); // throws a ZodError if the JSON does not match
const sheet = OrdersWorkbookUtil.getOrdersSheet(workbook)!;
const table = OrdersSheetUtil.getOrdersTable(sheet)!;
OrdersRow.getAmount(OrdersTableUtil.getRow(table, 0));
```

A zod bean checks the type of each cell and item, allows `null` where the schema allows it, and limits a string to its `enum` values. It does not check `minimum`, `maximum`, `minLength`, `maxLength` or `pattern`.

For a full example that you can run, see [examples/zod](examples/zod).