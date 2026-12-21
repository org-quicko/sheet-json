import { WorkbookUtil } from "@in-org-quicko/sheet-core";
import { OrdersRowUtil, OrdersTableUtil, SalesWorkbook, SalesWorkbookUtil, SummarySheetUtil, TotalsListUtil } from "./generated";

/**
 * Reads the sales workbook, marks each order as paid and builds a new workbook with the totals.
 * @param json - The JSON of a sales workbook, for example `input/sales_workbook.json`
 * @returns The new workbook
 * @throws ZodError if the JSON is not a valid sales workbook.
 */
export function settleOrders(json: unknown): SalesWorkbook {
	// 1. Validate the JSON. The result is typed plain JSON.
	const input = SalesWorkbook.parse(json);
	const inputTable = SummarySheetUtil.getOrdersTable(SalesWorkbookUtil.getSummarySheet(input)!)!;

	// 2. Create an empty workbook that has every sheet and block of the schema.
	const output = SalesWorkbookUtil.create();
	const sheet = SalesWorkbookUtil.getSummarySheet(output)!;
	const table = SummarySheetUtil.getOrdersTable(sheet)!;
	const totals = SummarySheetUtil.getTotalsList(sheet)!;

	// 3. Read and change rows with the typed getters and setters.
	let totalAmount = 0;
	for (let index = 0; index < inputTable.rows.length; index += 1) {
		const row = OrdersTableUtil.getRow(inputTable, index);
		OrdersRowUtil.setIsPaid(row, true);
		OrdersTableUtil.addRow(table, row);
		totalAmount += OrdersRowUtil.getAmount(row);
	}

	// 4. Add the values of the list.
	TotalsListUtil.addTotalOrders(totals, table.rows.length);
	TotalsListUtil.addTotalAmount(totals, totalAmount);
	TotalsListUtil.addCurrency(totals, "INR");

	return output;
}

/**
 * Converts the workbook to the names of the tabs of an XLSX file. The generic utils of
 * `@in-org-quicko/sheet-core` work on a generated workbook too.
 * @param workbook - The sales workbook
 * @returns The names of the XLSX tabs
 */
export function xlsxTabs(workbook: SalesWorkbook): string[] {
	return WorkbookUtil.toXlsx(workbook).SheetNames;
}
