import type { Column } from "../beans";

/** Functions for reading a column. */
export class ColumnUtil {
	/** Returns the header as text, or an empty string if the header is absent. */
	static getColumnHeader(column: Column): string {
		return String(column[0] ?? "");
	}
}
