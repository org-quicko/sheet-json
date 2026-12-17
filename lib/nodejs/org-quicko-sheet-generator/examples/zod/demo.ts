/* eslint-disable no-console */
import { readFileSync } from "node:fs";
import { ListUtils } from "@org-quicko/sheet";
import { OrdersRow, OrdersRowUtil, OrdersTableUtil, SalesWorkbook, SalesWorkbookUtil, SummarySheetUtil, TotalsListUtil } from "./generated";

const json = JSON.parse(readFileSync(new URL("./input/sales_workbook.json", import.meta.url), "utf-8"));

// 1. Validate the JSON. `parse` throws a ZodError if it does not match.
const workbook = SalesWorkbook.parse(json);

// 2. Read values with the generated utils. List accessors read the first matching item.
// The generated utils find each sheet and block by its name. They return null if it is missing.
const sheet = SalesWorkbookUtil.getSummarySheet(workbook)!;
const orders = SummarySheetUtil.getOrdersTable(sheet)!;
const totals = SummarySheetUtil.getTotalsList(sheet)!;

console.log("rows:", orders.rows.length);
console.log("ORD-2 customer:", OrdersRowUtil.getCustomer(OrdersTableUtil.getRow(orders, 1)));
console.log("ORD-2 paid_epoch:", OrdersRowUtil.getPaidEpoch(OrdersTableUtil.getRow(orders, 1)));
console.log("currency:", TotalsListUtil.valueOfCurrency(totals));

// 3. Change the parsed workbook in place.
const paidOrder = OrdersTableUtil.getRow(orders, 1);
OrdersRowUtil.setIsPaid(paidOrder, true);
OrdersRowUtil.setPaidEpoch(paidOrder, 1764633600000);
const newOrder: OrdersRow = ["ORD-3", "Meera", 300, false, null];
OrdersTableUtil.addRow(orders, newOrder);
ListUtils.replaceItem(totals, { order_count: orders.rows.length });
console.log("updated rows:", JSON.stringify(orders.rows));
console.log("order_count:", TotalsListUtil.valueOfOrderCount(totals));
console.log("updated workbook is valid:", SalesWorkbook.safeParse(JSON.parse(JSON.stringify(workbook))).success);

// 4. Reject bad data. The error gives the path of the bad cell.
const bad = structuredClone(json);
bad.sheets[0].blocks[0].rows[0][2] = "free";
const result = SalesWorkbook.safeParse(bad);
console.log("bad amount rejected:", !result.success, "at", JSON.stringify(result.error?.issues[0].path));
