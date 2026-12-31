# sheet-generator

A command-line tool which provides a simple workflow to generate TypeScript code from JSON schemas. Using this generator, you can generate zod beans and util classes for your [sheet-json](https://github.com/org-quicko/sheet-json) workbooks and use them in your projects.

### Overview
- This tool automates the generation of sheet objects, thus reducing manual model maintenance and ensuring consistency across your codebase.
- Reads JSON schemas that define fields, validations, and relationships.
- Outputs a zod bean (a schema and a type with the same name) and a util class with typed getters and setters for each workbook, sheet, table, row and list.

### Installation
```bash
npm install -D @in-org-quicko/sheet-generator
npm install @in-org-quicko/sheet-core zod
```

The generated code imports `@in-org-quicko/sheet-core` and `zod`. Each table header must be a string.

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

- Now you can generate TypeScript code from the JSON schema:
```bash
npm run generate
```

The TypeScript code will be generated in your output path. Now you can import it into your project as needed:

```ts
import { OrdersRowUtil, OrdersSheetUtil, OrdersTableUtil, OrdersWorkbook, OrdersWorkbookUtil, SummaryListUtil } from "./generated";

// Throws a ZodError if the JSON does not match the schema. The result is typed plain JSON.
const workbook: OrdersWorkbook = OrdersWorkbook.parse(json);

const sheet = OrdersWorkbookUtil.getOrdersSheet(workbook)!;
const table = OrdersSheetUtil.getOrdersTable(sheet)!;

const row = OrdersTableUtil.getRow(table, 0);
OrdersRowUtil.getAmount(row); // number
OrdersRowUtil.setIsPaid(row, true);
OrdersTableUtil.replaceRow(table, 0, row);

const list = OrdersSheetUtil.getSummaryList(sheet)!;
SummaryListUtil.addTotalOrders(list, 2);
SummaryListUtil.valueOfTotalOrders(list); // 2

// An empty workbook with every sheet and block of the schema
const empty = OrdersWorkbookUtil.create();
```

Each generated bean (`OrdersWorkbook`, `OrdersSheet`, `OrdersTable`, `OrdersRow`, `SummaryList`) is a zod schema and a TypeScript type with the same name, and it extends the bean of `@in-org-quicko/sheet-core`. Each `...Util` class has the methods that the generated classes of version 2 had, with the object as the first parameter.

The generated beans apply the field rules of the JSON schema: the type, `null` in the type, `enum`, `pattern`, `minLength`, `maxLength`, `minimum` and `maximum`. A row must have one cell for each column of the table.

You can add a column at the end of a table before its consumers generate their beans again. When a bean parses a table, it drops the columns that come after the last column of its schema. A consumer that parses a workbook and saves the result loses those columns. A column that is missing, renamed or in a different position fails validation. `addRow` and `replaceRow` reject a row with extra cells.

Ensure your IDE recognizes the generated directory as part of your project's source paths. Do not edit the generated files. Change the JSON schema and generate again.

### Example

[MovieSpace](examples/moviespace/) shows how to generate a `MoviesWorkbook`, add viewer ratings, and calculate vote counts and average ratings for a film catalogue.

Start with [submitMovieRating.ts](examples/moviespace/submitMovieRating.ts) and [rebuildMovieCatalogue.ts](examples/moviespace/rebuildMovieCatalogue.ts).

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
    - Generates zod beans and util classes from a specified JSON Schema file.
    - Alias: `s2o`
```bash
schema-to-objects --input <path-to-schema-file-or-directory> --output <path-to-output-directory>
```
When workbooks in one input directory use the same sheet name, the generator adds the workbook name to subsequent sheet types. The JSON names stay the same. Generate related schemas in one directory run. If a schema fails, the command exits with a nonzero status and leaves the previous output unchanged.

A generated row factory returns a partial row. Fill its cells with the generated setters. The generated table methods validate the row before adding it or replacing an existing row. An invalid row leaves the table unchanged.
