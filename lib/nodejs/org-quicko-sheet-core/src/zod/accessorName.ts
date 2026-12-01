type CamelCase<S extends string> = S extends `${infer Head}_${infer Tail}` ? `${Head}${Capitalize<CamelCase<Tail>>}` : S;

/**
 * The part of an accessor name after `get` or `set`. `paid_epoch` gives `PaidEpoch`,
 * the same name the generator uses for class methods.
 */
export type AccessorName<S extends string> = Capitalize<CamelCase<S>>;

/**
 * Converts a `snake_case` name to the part of an accessor name after `get` or `set`.
 * @param name - The column, item, block or sheet name, such as `paid_epoch`
 * @returns The accessor name part, such as `PaidEpoch`
 */
export const toAccessorName = (name: string): string => {
	const camelCaseName = name
		.split("_")
		.map((word, index) => (index === 0 ? word : word.charAt(0).toUpperCase() + word.slice(1)))
		.join("");
	return camelCaseName.charAt(0).toUpperCase() + camelCaseName.slice(1);
};

/**
 * Converts each name to its accessor name part.
 * @param owner - The name of the table, list, sheet or workbook that holds the names
 * @param names - The names to convert
 * @returns The accessor name parts, in the same order
 * @throws `Error` if two names give the same accessor name, such as `paid_on` and `paidOn`
 */
export const toAccessorNames = (owner: string, names: string[]): string[] => {
	const accessorNames = names.map(toAccessorName);
	accessorNames.forEach((accessorName, index) => {
		const firstIndex = accessorNames.indexOf(accessorName);
		if (firstIndex !== index) {
			throw new Error(`"${names[firstIndex]}" and "${names[index]}" in "${owner}" give the same accessor name, get${accessorName}. Rename one of them.`);
		}
	});
	return accessorNames;
};

/**
 * Compares two names without regard to case, like `Sheet.getBlock` and `List.getItem`.
 */
export const isSameName = (name: string, otherName: string): boolean => name.toLowerCase() === otherName.toLowerCase();
