---
name: sheet-json-schema-to-code
description: Generate typed TypeScript (zod beans and utils) or Java classes from a sheet-json schema so code calls getTotalIncome() instead of row[7]. Wraps the repo's real generators (@in-org-quicko/sheet-generator CLI, in.org.quicko.sheet:generator Maven plugin). Use when someone wants typed access to sheet-json in an application.
---

# Generate typed code from a schema

Load `sheet-json-format` first. This skill runs the repo's real generators. It does not generate code by hand, because hand-written code drifts from the schema and from the library.

Input: a `*.schema.json` in the sheet-json shape. With the `sheet-tools` MCP server (`mcp__sheet-tools__<tool>`):

1. `file_list` to find the schema, or `file_open` with its absolute path.
2. `schema_get` with format `outline` to check names and types, and with `json_schema` for the exact text the generators read.
3. Fix anything that makes poor code in the schema with `schema_update_field` (type, `format`, rename) before generating. See "Make the types good" below.
4. `file_save_as` with `to` set to the project's schema folder (for example `src/main/resources/schema/<name>.schema.json` or `schema/<name>.schema.json`) so the generator reads the same file the person edits. Without the server, read the file.
5. After generating, `workbook_create` with `schema_file` makes an empty sample workbook, and `workbook_validate` checks a real data file against the schema, which is a quick test that the generated code will read it.

 If the person only has data, build a schema with `sheet-json-schema-author` or `sheet-json-from-xlsx`.

Ask which language, and where the generated code goes, if the project does not make that obvious. Look at the target project first: `package.json` or `pom.xml`, and any existing generated folder.

## TypeScript (`@in-org-quicko/sheet-generator`, needs Node 22.12+)

1. Install the runtime and generator: `npm install @in-org-quicko/sheet-core zod` and `npm install -D @in-org-quicko/sheet-generator`. The generated code needs `@in-org-quicko/sheet-core` 1.x.
2. Put the schema in the project, for example `schema/<name>.schema.json`. The CLI takes a file or a directory of `.json` files.
3. Add a script and run it:

```json
{ "scripts": { "generate": "schema-to-objects --input schema --output src/generated" } }
```

```bash
npm run generate
```

4. Check the output. In folders:
   `workbook/<Name>Workbook.ts`, `sheets/<name-sheet>/<Name>Sheet.ts`, `tables/<name-table>/<Name>Table.ts` and `<Name>Row.ts`, `lists/<name-list>/<Name>List.ts`, plus `index.ts`. A block that more than one sheet uses goes in `tables/common/` or `lists/common/`.
5. The generated code needs no decorators and no `reflect-metadata`. Run `tsc --noEmit` to prove that it compiles.

What you get:

- A zod bean for each node, with the name that the class had before: `<Name>Workbook`, `<Name>Sheet`, `<Name>Table`, `<Name>Row`, `<Name>List`. Each is a zod schema and a type with the same name, and it extends the bean of `@in-org-quicko/sheet-core`. The data stays plain JSON.
- A `...Util` class for each bean, with static methods that take the object as the first parameter. `<Name>WorkbookUtil.create()` makes an empty workbook with every sheet and block.
- Workbook and sheet: `get<Name>Sheet(workbook)`, `add<Name>Sheet(workbook, sheet)`, `get<Name>Table(sheet)`, `add<Name>Table(sheet, table)`. A getter returns `null` when the node is not there.
- Table: `<Name>TableUtil.getRow(table, index)`, `addRow(table, row)`, `replaceRow(table, index, row)`.
- Table rows: `<Name>RowUtil.getOrderId(row)` and `setOrderId(row, value)`. The method name is the column name in PascalCase.
- Lists: `<Name>ListUtil.valueOfTotalOrders(list)` and `addTotalOrders(list, value)`. `valueOf...` returns `undefined` when the list does not have the item.
- Validation comes from the schema: `integer` → `z.int()`, `number` → `z.number()`, table column `object` → `z.record(z.string(), z.json().optional())`, untyped array column → `z.array(z.json())`. A nullable field (`["number","null"]`) is `.nullable()`. `enum`, `pattern`, `minLength`, `maxLength`, `minimum` and `maximum` become zod rules. A row is a tuple, so it must have one cell for each column.

Use it:

```ts
import { CapitalGainsWorkbook, CapitalGainsWorkbookUtil, EquitySheetUtil, TradesRowUtil, TradesTableUtil } from './generated'

const workbook = CapitalGainsWorkbook.parse(json) // throws a ZodError for invalid data
const sheet = CapitalGainsWorkbookUtil.getEquitySheet(workbook)!
const trade = TradesTableUtil.getRow(EquitySheetUtil.getTradesTable(sheet)!, 0)
TradesRowUtil.getSellValue(trade)
```

Use `safeParse` to get the problems as data instead of an exception. The generic utils of `@in-org-quicko/sheet-core` (`TableUtil`, `ListUtil`, `SheetUtil`, `WorkbookUtil.toXlsx`) work on the generated types too.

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

Generated Java row classes expose typed getters and setters (`getString`, `getBigDecimal`, `getLong` underneath, by the schema's `type` and `format`). A `number` with `"format": "BigDecimal"` becomes `java.math.BigDecimal`, an `integer` with `"format": "Long"` becomes `Long`, a plain `number` becomes `Double`, and a plain `integer` becomes `Integer`. An `array` becomes a `List` of the type of its `items`. An `object` with `properties` becomes a nested class of the row with a getter and a setter for each key, and one without them becomes `Map<String, Object>`. In TypeScript, the keys of an object and the items of an array are typed and checked too.

The value of a list item cannot be an object, or an array of objects or arrays. Both generators refuse a schema that has one, so put such data in a table.

## Make the types good

The generator can only be as precise as the schema. Before generating, check:

- Money columns have `"format": "BigDecimal"` (Java) and are `number`, not `string`.
- Date columns are named `*_epoch` and are numeric.
- Column and key names are the names you want as method names, since `buy_value` becomes `getBuyValue`.
- Names are unique within a block, and valid as identifiers.

Fix these in the schema, then regenerate. Never edit generated files, which carry an auto-generated header. Commit the schema, and either commit generated output or generate in the build, following what the project already does.

## Other generator commands

`json-to-schema` (`j2s`) derives a schema from a sample data file. `excel-to-schema` (`e2s`) reads a *definition* spreadsheet with `null_allowed`, `type`, `enum` and similar columns. Use them only when that is the input the person has.
