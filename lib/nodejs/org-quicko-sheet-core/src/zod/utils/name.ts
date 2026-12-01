type CamelCase<S extends string> = S extends `${infer Head}_${infer Tail}` ? `${Head}${Capitalize<CamelCase<Tail>>}` : S;

/**
 * The part of a util's name after `get` or `set`. `paid_epoch` gives `PaidEpoch`,
 * the same name the generator uses for class methods.
 */
export type MethodName<S extends string> = Capitalize<CamelCase<S>>;

/**
 * Converts a `snake_case` name to the part of a util's name after `get` or `set`.
 * @param name - The column, item, block or sheet name, such as `paid_epoch`
 * @returns The name part, such as `PaidEpoch`
 */
export const toMethodName = (name: string): string => {
	const camelCaseName = name
		.split("_")
		.map((word, index) => (index === 0 ? word : word.charAt(0).toUpperCase() + word.slice(1)))
		.join("");
	return camelCaseName.charAt(0).toUpperCase() + camelCaseName.slice(1);
};

/**
 * Converts each name to the part of a util's name after `get` or `set`.
 * @param owner - The name of the table, list, sheet or workbook that holds the names
 * @param names - The names to convert
 * @returns The name parts, in the same order
 * @throws `Error` if two names give the same util name, such as `paid_on` and `paidOn`
 */
export const toMethodNames = (owner: string, names: string[]): string[] => {
	const methodNames = names.map(toMethodName);
	methodNames.forEach((methodName, index) => {
		const firstIndex = methodNames.indexOf(methodName);
		if (firstIndex !== index) {
			throw new Error(`"${names[firstIndex]}" and "${names[index]}" in "${owner}" give the same util name, get${methodName}. Rename one of them.`);
		}
	});
	return methodNames;
};

/**
 * Compares two names without regard to case, like `Sheet.getBlock` and `List.getItem`.
 */
export const isSameName = (name: string, otherName: string): boolean => name.toLowerCase() === otherName.toLowerCase();
