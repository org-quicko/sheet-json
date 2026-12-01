import { z } from "zod";
import { JsonValue, ListJson, Metadata, Row, SheetJson, TableJson, WorkbookJson, blockJsonSchema, jsonValueSchema, metadataSchema, sheetJsonSchema } from "./schemas";

type CamelCase<S extends string> = S extends `${infer Head}_${infer Tail}` ? `${Head}${Capitalize<CamelCase<Tail>>}` : S;

/**
 * The part of an accessor name after `get` or `set`. `paid_epoch` gives `PaidEpoch`,
 * the same name the generator uses for class methods.
 */
export type AccessorName<S extends string> = Capitalize<CamelCase<S>>;

/**
 * Column or item names mapped to the zod schema of their values.
 */
export type Fields = Record<string, z.ZodType>;

/**
 * Typed getters and setters for the cells of one row, plus `create`.
 * A setter returns a new row and does not change the row it gets.
 */
export type RowAccessors<C extends Fields> = {
	[K in keyof C & string as `get${AccessorName<K>}`]: (row: Row) => z.output<C[K]>;
} & {
	[K in keyof C & string as `set${AccessorName<K>}`]: (row: Row, value: z.output<C[K]>) => Row;
} & {
	/** Builds a row in header order. A column with no value gets `null`. */
	create(values: { [K in keyof C & string]?: z.output<C[K]> }): Row;
};

/**
 * A table definition: its zod schema, row operations and row accessors.
 */
export type TableDefinition<N extends string = string, C extends Fields = Fields> = {
	readonly entity: "table";
	readonly name: N;
	readonly header: readonly string[];
	readonly schema: z.ZodType<TableJson>;
	/** Getters and setters for the cells of a row, like the generated row class. */
	readonly row: RowAccessors<C>;
	parse(json: unknown): TableJson;
	/** Returns an empty table with the defined header. */
	create(): TableJson;
	getRows(table: TableJson): Row[];
	/** @throws `RangeError` if the index is out of bounds. */
	getRow(table: TableJson, index: number): Row;
	addRow<T extends TableJson>(table: T, row: Row): T;
	/** @throws `RangeError` if the index is out of bounds. */
	replaceRow<T extends TableJson>(table: T, index: number, row: Row): T;
	/** @throws `RangeError` if the index is out of bounds. */
	removeRow<T extends TableJson>(table: T, index: number): T;
};

/**
 * A list definition: its zod schema, plus a getter and a setter for each item.
 * A setter replaces the item with the same key, or adds it, and returns a new list.
 */
export type ListDefinition<N extends string = string, I extends Fields = Fields> = {
	readonly entity: "list";
	readonly name: N;
	readonly schema: z.ZodType<ListJson>;
	parse(json: unknown): ListJson;
	/** Returns a list with no items. */
	create(): ListJson;
} & {
	[K in keyof I & string as `get${AccessorName<K>}`]: (list: ListJson) => z.output<I[K]> | undefined;
} & {
	[K in keyof I & string as `set${AccessorName<K>}`]: <L extends ListJson>(list: L, value: z.output<I[K]>) => L;
};

/**
 * The part of a definition that a sheet or workbook needs from its children.
 */
export type ChildDefinition = { readonly entity: "table" | "list" | "sheet"; readonly name: string; readonly schema: z.ZodType; create(): unknown };

type BlockDefinition = ChildDefinition & { readonly entity: "table" | "list" };

type SheetChildDefinition = ChildDefinition & { readonly entity: "sheet" };

type JsonOf<D> = D extends { entity: "table" } ? TableJson : D extends { entity: "list" } ? ListJson : D extends { entity: "sheet" } ? SheetJson : never;

/**
 * A getter and a setter for each child of a sheet or workbook.
 * A getter returns `null` when the child is missing. A setter replaces the child
 * with the same name, or adds it, and returns a new parent.
 */
export type ChildAccessors<P, D extends ChildDefinition> = {
	[Child in D as `get${AccessorName<Child["name"]>}`]: (parent: P) => JsonOf<Child> | null;
} & {
	[Child in D as `set${AccessorName<Child["name"]>}`]: <T extends P>(parent: T, child: JsonOf<Child>) => T;
};

/**
 * A sheet definition: its zod schema, plus a getter and a setter for each block.
 */
export type SheetDefinition<N extends string = string, B extends BlockDefinition = BlockDefinition> = {
	readonly entity: "sheet";
	readonly name: N;
	readonly schema: z.ZodType<SheetJson>;
	parse(json: unknown): SheetJson;
	/** Returns a sheet that holds an empty copy of each defined block. */
	create(): SheetJson;
} & ChildAccessors<SheetJson, B>;

/**
 * A workbook definition: its zod schema, plus a getter and a setter for each sheet.
 */
export type WorkbookDefinition<N extends string = string, S extends SheetChildDefinition = SheetChildDefinition> = {
	readonly entity: "workbook";
	readonly name: N;
	readonly schema: z.ZodType<WorkbookJson>;
	parse(json: unknown): WorkbookJson;
	/** Returns a workbook that holds an empty copy of each defined sheet. */
	create(): WorkbookJson;
} & ChildAccessors<WorkbookJson, S>;

const toAccessorName = (name: string): string => {
	const camel = name
		.split("_")
		.map((word, index) => (index === 0 ? word : word.charAt(0).toUpperCase() + word.slice(1)))
		.join("");
	return camel.charAt(0).toUpperCase() + camel.slice(1);
};

const sameName = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

const nameSchema = (name: string) => z.string().refine((value) => sameName(value, name), { message: `Expected the name "${name}"` });

/** Throws when two fields give the same accessor name, such as `paid_on` and `paidOn`. */
const accessorNames = (owner: string, names: string[]): string[] => {
	const accessors = names.map(toAccessorName);
	accessors.forEach((accessor, index) => {
		const first = accessors.indexOf(accessor);
		if (first !== index) {
			throw new Error(`"${names[first]}" and "${names[index]}" in "${owner}" give the same accessor name, get${accessor}. Rename one of them.`);
		}
	});
	return accessors;
};

const checkIndex = (length: number, index: number): void => {
	if (!Number.isInteger(index) || index < 0 || index >= length) {
		throw new RangeError(`Index out of bounds: ${index}`);
	}
};

/** Copies issues from a child's parse result into its parent, under the child's path. */
const copyIssues = (ctx: z.RefinementCtx, error: z.ZodError, path: PropertyKey[]): void => {
	error.issues.forEach((issue) => ctx.addIssue({ code: "custom", message: issue.message, path: [...path, ...issue.path] }));
};

/**
 * Defines a table block by its name and its columns, in header order.
 *
 * The result has a zod schema for the table, operations on its rows, and in `row`
 * a getter and a setter for each column: `getPaidEpoch(row)` and `setPaidEpoch(row, value)`,
 * the same names as the generated row class. Nothing changes the table or row it gets.
 *
 * @param name The table name, such as `payment_table`.
 * @param columns Each column name mapped to the zod schema of its cells, in header order.
 * @throws `Error` if a column name looks like an array index, such as `2024`, because
 * JavaScript moves such keys to the front of an object and the column order is lost.
 */
export function defineTable<const N extends string, C extends Fields>(name: N, columns: C): TableDefinition<N, C> {
	const header = Object.keys(columns);
	const indexLike = header.find((column) => /^(0|[1-9]\d*)$/.test(column));
	if (indexLike !== undefined) {
		throw new Error(`Column "${indexLike}" in "${name}" looks like an array index, so its position in the header is not kept. Rename the column.`);
	}
	const accessors = accessorNames(name, header);

	const schema = z.looseObject({
		"@entity": z.literal("table"),
		name: nameSchema(name),
		metadata: metadataSchema,
		header: z.array(z.string()).refine((value) => header.every((column, index) => value[index] === column), {
			message: `The header must start with ${header.join(", ")}, in this order`,
		}),
		rows: z.array(z.tuple(Object.values(columns) as [z.ZodType, ...z.ZodType[]]).rest(jsonValueSchema)),
	}) as unknown as z.ZodType<TableJson>;

	const row: Record<string, unknown> = {
		create: (values: Record<string, JsonValue | undefined>): Row => header.map((column) => values[column] ?? null),
	};
	accessors.forEach((accessor, index) => {
		row[`get${accessor}`] = (cells: Row) => cells[index];
		row[`set${accessor}`] = (cells: Row, value: JsonValue): Row => {
			const next = [...cells];
			while (next.length < index) next.push(null);
			next[index] = value;
			return next;
		};
	});

	return {
		entity: "table",
		name,
		header,
		schema,
		row: row as RowAccessors<C>,
		parse: (json) => schema.parse(json),
		create: () => ({ "@entity": "table", name, metadata: {}, header: [...header], rows: [] }),
		getRows: (table) => table.rows,
		getRow: (table, index) => {
			checkIndex(table.rows.length, index);
			return table.rows[index];
		},
		addRow: (table, newRow) => ({ ...table, rows: [...table.rows, newRow] }),
		replaceRow: (table, index, newRow) => {
			checkIndex(table.rows.length, index);
			return { ...table, rows: table.rows.map((current, i) => (i === index ? newRow : current)) };
		},
		removeRow: (table, index) => {
			checkIndex(table.rows.length, index);
			return { ...table, rows: table.rows.filter((_, i) => i !== index) };
		},
	};
}

/**
 * Defines a list block by its name and the items it can hold.
 *
 * The result has a zod schema for the list, and a getter and a setter for each item:
 * `getCurrency(list)` and `setCurrency(list, value)`. Keys match without regard to case,
 * like `List.getItem`. A setter returns a new list and does not change the list it gets.
 *
 * @param name The list name, such as `settings_list`.
 * @param items Each item key mapped to the zod schema of its value.
 */
export function defineList<const N extends string, I extends Fields>(name: N, items: I): ListDefinition<N, I> {
	const keys = Object.keys(items);
	const accessors = accessorNames(name, keys);

	const schema = z.looseObject({
		"@entity": z.literal("list"),
		name: nameSchema(name),
		metadata: metadataSchema,
		items: z.array(z.record(z.string(), jsonValueSchema)).superRefine((values, ctx) => {
			values.forEach((item, index) => {
				Object.entries(item).forEach(([key, value]) => {
					const known = keys.find((k) => sameName(k, key));
					const result = known === undefined ? undefined : items[known].safeParse(value);
					if (result && !result.success) copyIssues(ctx, result.error, [index, key]);
				});
			});
		}),
	}) as unknown as z.ZodType<ListJson>;

	const definition: Record<string, unknown> = {
		entity: "list",
		name,
		schema,
		parse: (json: unknown) => schema.parse(json),
		create: (): ListJson => ({ "@entity": "list", name, metadata: {}, items: [] }),
	};
	keys.forEach((key, index) => {
		const findKey = (item: Metadata) => Object.keys(item).find((k) => sameName(k, key));
		definition[`get${accessors[index]}`] = (list: ListJson) => {
			const item = list.items.find((i) => findKey(i) !== undefined);
			return item === undefined ? undefined : item[findKey(item)!];
		};
		definition[`set${accessors[index]}`] = (list: ListJson, value: JsonValue) => {
			const at = list.items.findIndex((i) => findKey(i) !== undefined);
			const item = { [at === -1 ? key : findKey(list.items[at])!]: value };
			return { ...list, items: at === -1 ? [...list.items, item] : list.items.map((current, i) => (i === at ? item : current)) };
		};
	});

	return definition as ListDefinition<N, I>;
}

type Parent = { name: string; [key: string]: unknown };

/** Builds the zod schema, `create` and the child accessors of a sheet or workbook. */
function defineParent(entity: "sheet" | "workbook", name: string, key: "blocks" | "sheets", children: readonly ChildDefinition[], childrenSchema: z.ZodArray<z.ZodType<{ name: string; "@entity": string }>>) {
	const accessors = accessorNames(
		name,
		children.map((child) => child.name),
	);

	const schema = z.looseObject({
		"@entity": z.literal(entity),
		name: nameSchema(name),
		metadata: metadataSchema,
		[key]: childrenSchema.superRefine((values, ctx) => {
			values.forEach((value, index) => {
				const child = children.find((c) => sameName(c.name, value.name));
				if (child === undefined) return;
				if (child.entity !== value["@entity"]) {
					ctx.addIssue({ code: "custom", message: `"${child.name}" must be a ${child.entity}`, path: [index, "@entity"] });
					return;
				}
				const result = child.schema.safeParse(value);
				if (!result.success) copyIssues(ctx, result.error, [index]);
			});
		}),
	});

	const definition: Record<string, unknown> = {
		entity,
		name,
		schema,
		parse: (json: unknown) => schema.parse(json),
		create: () => ({ "@entity": entity, name, metadata: {}, [key]: children.map((child) => child.create()) }),
	};
	children.forEach((child, index) => {
		const find = (parent: Parent) => (parent[key] as Parent[]).findIndex((c) => sameName(c.name, child.name));
		definition[`get${accessors[index]}`] = (parent: Parent) => {
			const at = find(parent);
			return at === -1 ? null : (parent[key] as Parent[])[at];
		};
		definition[`set${accessors[index]}`] = (parent: Parent, value: Parent) => {
			const at = find(parent);
			const list = parent[key] as Parent[];
			return { ...parent, [key]: at === -1 ? [...list, value] : list.map((current, i) => (i === at ? value : current)) };
		};
	});
	return definition;
}

/**
 * Defines a sheet by its name and its blocks.
 *
 * The result has a zod schema that checks each defined block against its own
 * definition and accepts other blocks as they are. It also has a getter and a setter
 * for each block: `getPaymentTable(sheet)` and `setPaymentTable(sheet, table)`, the same
 * getter names as the generated sheet class. Names match without regard to case.
 *
 * @param name The sheet name, such as `summary_sheet`.
 * @param blocks The table and list definitions that the sheet holds.
 */
export function defineSheet<const N extends string, const B extends readonly BlockDefinition[]>(name: N, blocks: B): SheetDefinition<N, B[number]> {
	return defineParent("sheet", name, "blocks", blocks, z.array(blockJsonSchema)) as SheetDefinition<N, B[number]>;
}

/**
 * Defines a workbook by its name and its sheets.
 *
 * The result has a zod schema that checks each defined sheet against its own
 * definition and accepts other sheets as they are. It also has a getter and a setter
 * for each sheet: `getSummarySheet(workbook)` and `setSummarySheet(workbook, sheet)`.
 *
 * @param name The workbook name, such as `report_workbook`.
 * @param sheets The sheet definitions that the workbook holds.
 */
export function defineWorkbook<const N extends string, const S extends readonly SheetChildDefinition[]>(name: N, sheets: S): WorkbookDefinition<N, S[number]> {
	return defineParent("workbook", name, "sheets", sheets, z.array(sheetJsonSchema)) as WorkbookDefinition<N, S[number]>;
}

