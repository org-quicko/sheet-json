---
name: sheet-json-schema-to-code
description: Generate typed TypeScript zod beans or Java classes from a sheet-json schema so code calls getTotalIncome() instead of row[7]. Wraps the repo's real generators (@org-quicko/sheet-generator CLI, in.org.quicko.sheet:generator Maven plugin). Use when someone wants typed access to sheet-json in an application.
---

# Generate typed classes from a schema

Load `sheet-json-format` first. This skill runs the repo's real generators. It does not generate code by hand, because hand-written code drifts from the schema and from the libraries.

Input: a `*.schema.json` in the sheet-json shape. With the `sheet-tools` MCP server (`mcp__sheet-tools__<tool>`):

1. `file_list` to find the schema, or `file_open` with its absolute path.
2. `schema_get` with format `outline` to check names and types, and with `json_schema` for the exact text the generators read.
3. Fix anything that makes poor code in the schema with `schema_update_field` (type, `format`, rename) before generating. See "Make the types good" below.
4. `file_save_as` with `to` set to the project's schema folder (for example `src/main/resources/schema/<name>.schema.json` or `schema/<name>.schema.json`) so the generator reads the same file the person edits. Without the server, read the file.
5. After generating, `workbook_create` with `schema_file` makes an empty sample workbook, and `workbook_validate` checks a real data file against the schema, which is a quick test that the typed classes will read it.

 If the person only has data, build a schema with `sheet-json-schema-author` or `sheet-json-from-xlsx`.

Ask which language, and where the generated code goes, if the project does not make that obvious. Look at the target project first: `package.json` or `pom.xml`, and any existing generated folder.

## TypeScript (`@org-quicko/sheet-generator`, needs Node 22.12+)

1. Install the runtime and generator: `npm install @org-quicko/sheet zod` and `npm install -D @org-quicko/sheet-generator`.
2. Put the schema in the project, for example `schema/<name>.schema.json`. The CLI takes a file or a directory of `.json` files.
3. Add a script and run it:

```json
{ "scripts": { "generate": "schema-to-objects --input schema --output src/generated" } }
```

```bash
npm run generate
```

4. Check the output. One zod bean per node, in folders:
   `workbook/<Name>Workbook.ts`, `sheets/<name-sheet>/<Name>Sheet.ts`, `tables/<name-table>/<Name>Table.ts` and `<Name>Row.ts`, `lists/<name-list>/<Name>List.ts`, plus `index.ts`.
5. Run `tsc --noEmit` to prove the generated code compiles. No decorators or `reflect-metadata` are needed.

What you get:

- Each workbook, sheet, table, row and list is a zod schema and a type with the same name. Each bean has one `<Bean>Util` with all its methods. `OrdersWorkbook.parse(json)` checks the JSON and returns plain JSON.
- Table rows: `OrdersRowUtil.getOrderId(row)`, `OrdersRowUtil.getAmount(row)`, with matching setters that return a new row. `OrdersRowUtil.create(values)` makes a row. `OrdersRowUtil.header` has the column names. The method name is the column name in PascalCase.
- Lists: `SummaryListUtil.getTotalOrders(list)` returns the value or `null`. `SummaryListUtil.setGeneratedBy(list, value)` replaces the item, or adds it at the end.
- A util per bean, such as `OrdersSheetUtil.getOrdersTable(sheet)` and `OrdersTableUtil.getRow(table, 0)`. No util changes the object it gets.
- Types come from the schema: `integer` and `number` → `z.number()`, a string `enum` → `z.enum([...])`, `object` → `z.record(z.string(), z.json())`, `array` → `z.array(z.json())`. Each cell can be `null`.

Use it:

```ts
import { CapitalGainsWorkbook, CapitalGainsWorkbookUtil, TradesRowUtil, TradesSheetUtil, TradesTableUtil } from './generated'

const workbook = CapitalGainsWorkbook.parse(json)
const sheet = CapitalGainsWorkbookUtil.getTradesSheet(workbook)!
const trade = TradesTableUtil.getRow(TradesSheetUtil.getTradesTable(sheet)!, 0)
TradesRowUtil.getSellValue(trade)
```

Confirm the exact accessors against the generated files before writing usage code, since the names follow the schema.

## Java (`in.org.quicko.sheet:generator` Maven plugin)

1. Put the schema in `src/main/resources/schema/`.
2. Add the plugin and the core library (`in.org.quicko.sheet:core`) to `pom.xml`. The `schema-to-pojo` goal runs in `generate-sources`:

```xml
<plugin>
  <groupId>in.org.quicko.sheet</groupId>
  <artifactId>generator</artifactId>
  <configuration>
    <sourcePath>src/main/resources/schema/workbook.json</sourcePath>
    <targetPackage>com.example.tax.capitalgains</targetPackage>
  </configuration>
  <executions>
    <execution><goals><goal>schema-to-pojo</goal></goals></execution>
  </executions>
</plugin>
```

   `sourcePath` and `targetPackage` are required. `outputDirectory` defaults to `${project.build.directory}/generated-sources/main/java`. Take the current plugin and core versions from the repository's `pom.xml` files or Maven Central. Do not guess them.
3. Run `mvn generate-sources` (or `mvn compile`) and read the generated sources.
4. Read data with the core library's mapper, which reads decimals as `BigDecimal`:

```java
JsonMapper mapper = new in.org.quicko.sheet.mapper.JsonMapper();
CapitalGainsWorkbook workbook = mapper.readValue(json, CapitalGainsWorkbook.class);
```

Generated Java row classes expose typed getters and setters (`getString`, `getBigDecimal`, `getLong` underneath, by the schema's `type` and `format`). A `number` with `"format": "BigDecimal"` becomes `java.math.BigDecimal`, an `integer` with `"format": "Long"` becomes `Long`, and a plain `integer` becomes `Integer`.

## Make the types good

The generator can only be as precise as the schema. Before generating, check:

- Money columns have `"format": "BigDecimal"` (Java) and are `number`, not `string`.
- Date columns are named `*_epoch` and are numeric.
- Column and key names are the names you want as method names, since `buy_value` becomes `getBuyValue`.
- Names are unique within a block, and valid as identifiers.

Fix these in the schema, then regenerate. Never edit generated files, which carry an auto-generated header. Commit the schema, and either commit generated output or generate in the build, following what the project already does.

## Other generator commands

`json-to-schema` (`j2s`) derives a schema from a sample data file. `excel-to-schema` (`e2s`) reads a *definition* spreadsheet with `null_allowed`, `type`, `enum` and similar columns. Use them only when that is the input the person has.
