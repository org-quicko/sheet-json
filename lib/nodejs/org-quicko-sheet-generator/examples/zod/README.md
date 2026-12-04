# Zod example

This example generates zod beans for a sales workbook and uses them on plain JSON.

| Path | Contents |
|---|---|
| `input/sales_workbook.json` | The workbook JSON: one sheet with an `orders_table` and a `totals_list` |
| `schema/sales_workbook.schema.json` | The JSON Schema that `json-to-schema` made from the workbook JSON |
| `generated/` | The zod beans and their utils that `schema-to-objects --target zod` made from the schema |
| `demo.ts` | Validates, reads and changes the workbook JSON with the beans, and rejects bad data |

## Run the example

From the `org-quicko-sheet-generator` folder:

```bash
npm install
npm run example:zod
```

The output is:

```text
rows: 2
ORD-2 customer: Ravi
ORD-2 paid_epoch: null
currency: INR
updated rows: [["ORD-1","Asha",1250.5,true,1764547200000],["ORD-2","Ravi",640,true,1764633600000],["ORD-3","Meera",300,false,null]]
order_count: 3
original rows unchanged: true
updated workbook is valid: true
bad amount rejected: true at ["sheets",0,"blocks",0,"rows",0,2]
```

## Generate the beans again

After you change `input/sales_workbook.json` or the generator, build the generator and generate the schema and the beans again:

```bash
npm run build
npm run example:zod:generate
```
