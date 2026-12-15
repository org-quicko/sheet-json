# sheet-generator

A command-line tool that generates JSON Schemas from workbook JSON or Excel files, and zod beans for [`@org-quicko/sheet`](../org-quicko-sheet-core) from these schemas.

### Installation
```bash
npm install -D @org-quicko/sheet-generator
npm install @org-quicko/sheet zod
```

The generated beans need `@org-quicko/sheet` (3.x) and `zod` (4.x).

##### Prerequisites
- Node.js: v22.12.0 or higher

### A typical workflow

1. Make a JSON Schema of your workbook with `json-to-schema` or `excel-to-schema`. Keep the schema in your codebase.
2. Add a script to your `package.json`:
   ```json
   {
     "scripts": {
       "generate": "schema-to-objects --input <schema file or folder> --output <output folder>"
     }
   }
   ```
3. Generate the zod beans:
   ```bash
   npm run generate
   ```

### Available commands

- `excel-to-schema`
    - Generates a JSON Schema from an Excel file.
    - Alias: `e2s`
```bash
excel-to-schema --input <path-to-excel-file-or-directory> --output <path-to-output-directory>
```

- `json-to-schema`
    - Generates a JSON Schema from a workbook JSON file.
    - Alias: `j2s`
```bash
json-to-schema --input <path-to-json-file-or-directory> --output <path-to-output-directory>
```

- `schema-to-objects`
    - Generates zod beans from a JSON Schema file, or from each schema file in a folder and its subfolders.
    - Alias: `s2o`
```bash
schema-to-objects --input <path-to-schema-file-or-directory> --output <path-to-output-directory>
```

### Generated beans

The generator writes TypeScript beans with PascalCase names in kebab-case folders. It uses the part after the last dot for the bean, folder, and accessor names. For example, `pro.quicko.workspace.member_workspace_table` gives `MemberWorkspaceTable.ts` in `tables/member-workspace-table`. The JSON keeps the full name.

Generation stops if different workbook, sheet, or block names have the same last part, ignoring case. It also stops if two definitions give the same bean or accessor name. Many sheets can share one block definition.

Generate into a clean folder when you replace files from an earlier generator version.

| File                            | Contents                                                                                  |
| ------------------------------- | ----------------------------------------------------------------------------------------- |
| `workbook/<Name>Workbook.ts`    | The workbook bean and `<Name>WorkbookUtil` with `get<Sheet>` and `add<Sheet>`             |
| `sheets/<sheet>/<Name>Sheet.ts` | The sheet bean and `<Name>SheetUtil` with `get<Block>` and `add<Block>`                   |
| `tables/<table>/<Name>Row.ts`   | The row bean and `<Name>RowUtil` with `header`, `create`, `get<Column>` and `set<Column>` |
| `tables/<table>/<Name>Table.ts` | The table bean and `<Name>TableUtil` with `getRow`, `addRow` and `replaceRow`             |
| `lists/<list>/<Name>List.ts`    | The list bean and `<Name>ListUtil` with `create`, `get<Key>` and `set<Key>`               |

Each workbook, sheet, table, row, and list is a zod schema and a type with the same name. Each bean has one util with all its methods. Each value has a `get` method and a `set` method. No util method changes the object it gets. A method that changes data returns a new object. The `get` methods of a workbook or sheet util return `null` if the sheet or block is missing. The `get` methods of a list util return `null` if the list does not have the key. The `set` methods of a list util replace the item with the key, or add it at the end.

```ts
import { OrdersRow, OrdersRowUtil, OrdersSheetUtil, OrdersTableUtil, OrdersWorkbook, OrdersWorkbookUtil } from "./generated";

const workbook = OrdersWorkbook.parse(json); // throws a ZodError if the JSON does not match
const sheet = OrdersWorkbookUtil.getOrdersSheet(workbook)!;
const table = OrdersSheetUtil.getOrdersTable(sheet)!;
const row: OrdersRow = OrdersTableUtil.getRow(table, 0);
const amount = OrdersRowUtil.getAmount(row);
```

Call `OrdersWorkbookUtil.create()` to make an empty workbook with all its sheets, blocks, and table headers. The sheet, table, and list utils also have `create()` methods.

Each table has its own row type. Use `OrdersRowUtil.create({ amount: 10 })` to make a row for an orders table. A numeric header such as `2024` stays in its schema position and has the `get2024` and `set2024` methods.

### Parsing rules

- Parsing keeps extra sheets, tables, and lists. It finds known sheet and block names without regard to case and keeps the names from the input. A generated workbook accepts any workbook name.
- A known list keeps extra items and checks known keys without regard to case.
- A known table header must start with the columns from its schema in the same order. Extra columns at the end and their cells stay in the result.
- Each cell can be `null`, also when its schema gives a non-null type. A getter can return `null`. Parsing fills missing cells at the end of a row with `null`.
- Parsing accepts `null` IDs and metadata.
- A bean checks the type of each cell and item, and limits a string to its `enum` values. It does not check `minimum`, `maximum`, `minLength`, `maxLength` or `pattern`.

For a full example that you can run, see [examples/zod](examples/zod).

### Migrate from 2.x

- The generator writes zod beans only. It does not write classes or mixins. Remove `--target` from your `schema-to-objects` script.
- The beans import from `@org-quicko/sheet` 3.x.
- Remove `reflect-metadata`, `class-transformer` and `class-validator` from your project if nothing else uses them.
- Delete the old output folder and generate the beans again.
