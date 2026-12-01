# sheet
TypeScript toolkit featuring spreadsheet-like data structure &amp; related utilities for modern internet applications.

## Why?

- **Data Portability**: JSON is a lightweight and language-independent format. Using JSON to represent spreadsheet data allows easy sharing, exporting, or transforming data across different platforms.
- **Interoperability**: Applications or APIs that need to handle spreadsheet data programmatically can leverage this format to process data from various sources.
- **Automation**: Sheet JSON allows for easy automation and manipulation of complex data structures (such as large tradebooks or reports) by transforming or merging data without manual spreadsheet manipulation.
- **Standardized Structure**: This ensures that the data layout (headers, rows) and any metadata (sheet names, discriminators) are clearly defined and accessible in a programmatic manner.

## 📦 Installation

```bash
npm install @org-quicko/sheet
```

## Zod schemas and utils

`@org-quicko/sheet/zod` has the same structure as the classes, for plain JSON. `tableSchema`, `listSchema`, `sheetSchema` and `workbookSchema` validate workbook JSON with [zod](https://zod.dev). `TableUtils`, `ListUtils`, `SheetUtils` and `WorkbookUtils` have the same methods as the classes, and return new objects, so the data can pass from a server to a browser as it is. Install `zod` to use it.

```typescript
import { z } from "zod";
import { TableUtils, defineRow, tableSchema } from "@org-quicko/sheet/zod";

const PaymentRow = defineRow({ reference: z.string(), amount: z.number() });
const paymentTableSchema = tableSchema.extend({ name: z.literal("payment_table"), rows: z.array(PaymentRow.schema) });

const table = paymentTableSchema.parse(json);
const row = PaymentRow.setAmount(TableUtils.getRow(table, 0), 175);
PaymentRow.getAmount(row); // 175
```

See [docs/guides/zod.mdx](docs/guides/zod.mdx).