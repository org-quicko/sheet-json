/**
 * A value that JSON can hold.
 */
export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

/**
 * One table row. Each value belongs to the header column at the same index.
 */
export type Row = JsonValue[];

/**
 * User-defined annotations on a workbook, sheet or block.
 */
export type Metadata = { [key: string]: JsonValue };

/**
 * A table block as plain JSON.
 */
export type TableJson = {
	"@entity": "table";
	name: string;
	metadata?: Metadata;
	header: string[];
	rows: Row[];
};

/**
 * A list block as plain JSON. Each item is an object with one key.
 */
export type ListJson = {
	"@entity": "list";
	name: string;
	metadata?: Metadata;
	items: Metadata[];
};

/**
 * A table or list block as plain JSON.
 */
export type BlockJson = TableJson | ListJson;

/**
 * A sheet as plain JSON.
 */
export type SheetJson = {
	"@entity": "sheet";
	name: string;
	metadata?: Metadata;
	blocks: BlockJson[];
};

/**
 * A workbook as plain JSON.
 */
export type WorkbookJson = {
	"@entity": "workbook";
	name: string;
	metadata?: Metadata;
	sheets: SheetJson[];
};
