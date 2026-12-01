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

`@org-quicko/sheet/zod` validates workbook JSON with [zod](https://zod.dev) and reads and updates it with utils: getters and setters that have the same names as the generated class methods. It works on plain JSON and returns new objects, so the data can pass from a server to a browser as it is. Install `zod` to use it.

```typescript
import { z } from "zod";
import { defineTable } from "@org-quicko/sheet/zod";

const PaymentTable = defineTable("payment_table", { reference: z.string(), amount: z.number() });

const table = PaymentTable.parse(json);
const row = PaymentTable.row.setAmount(PaymentTable.getRow(table, 0), 175);
PaymentTable.row.getAmount(row); // 175
```

See [docs/guides/zod.mdx](docs/guides/zod.mdx).