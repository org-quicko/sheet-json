/* eslint-disable no-console */
import { readFileSync } from "node:fs";
import { ListUtils, SheetUtils, WorkbookUtils } from "@org-quicko/sheet/zod";
import { OrdersRow, OrdersTableUtil, SalesWorkbook, SalesWorkbookUtil, SummarySheetUtil, TotalsListUtil } from "./generated";

const json = JSON.parse(readFileSync(new URL("./input/sales_workbook.json", import.meta.url), "utf-8"));

// 1. Validate the JSON. `parse` throws a ZodError if it does not match.
const workbook = SalesWorkbook.parse(json);

// 2. Read values with the same method names as the generated classes.
// The generated utils find each sheet and block by its name. They return null if it is missing.
const sheet = SalesWorkbookUtil.getSummarySheet(workbook)!;
const orders = SummarySheetUtil.getOrdersTable(sheet)!;
const totals = SummarySheetUtil.getTotalsList(sheet)!;

console.log("rows:", orders.rows.length);
console.log("ORD-2 customer:", OrdersRow.getCustomer(OrdersTableUtil.getRow(orders, 1)));
console.log("ORD-2 paid_epoch:", OrdersRow.getPaidEpoch(OrdersTableUtil.getRow(orders, 1)));
console.log("currency:", TotalsListUtil.valueOfCurrency(totals));

// 3. Change values. Each util returns a new object and does not change the object it gets.
// The generated utils have the methods of the generated classes. For other changes, such as
// replacing a block or an item, use the generic utils of @org-quicko/sheet/zod.
const paidOrder = OrdersRow.setPaidEpoch(OrdersRow.setIsPaid(OrdersTableUtil.getRow(orders, 1), true), 1764633600000);
const newOrder = OrdersRow.create({ order_id: "ORD-3", customer: "Meera", amount: 300, is_paid: false });
const updatedOrders = OrdersTableUtil.addRow(OrdersTableUtil.replaceRow(orders, 1, paidOrder), newOrder);
const updatedTotals = ListUtils.replaceItem(totals, { order_count: 3 });
const updated = WorkbookUtils.replaceSheet(workbook, SheetUtils.replaceBlock(SheetUtils.replaceBlock(sheet, updatedOrders), updatedTotals));

console.log("updated rows:", JSON.stringify(updatedOrders.rows));
console.log("order_count:", TotalsListUtil.valueOfOrderCount(updatedTotals));
console.log("original rows unchanged:", orders.rows.length === 2);
console.log("updated workbook is valid:", SalesWorkbook.safeParse(JSON.parse(JSON.stringify(updated))).success);

// 4. Reject bad data. The error gives the path of the bad cell.
const bad = structuredClone(json);
bad.sheets[0].blocks[0].rows[0][2] = "free";
const result = SalesWorkbook.safeParse(bad);
console.log("bad amount rejected:", !result.success, "at", JSON.stringify(result.error?.issues[0].path));
