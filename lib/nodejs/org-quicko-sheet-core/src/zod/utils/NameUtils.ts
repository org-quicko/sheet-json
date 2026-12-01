type CamelCase<S extends string> = S extends `${infer Head}_${infer Tail}` ? `${Head}${Capitalize<CamelCase<Tail>>}` : S;

/**
 * The part of a method name after `get`, `set`, `valueOf` or `add`. `paid_epoch` gives
 * `PaidEpoch`, the same name the generator uses for class methods.
 */
export type MethodName<S extends string> = Capitalize<CamelCase<S>>;

export const NameUtils = {
	/**
	 * Converts a `snake_case` name to the part of a method name after `get` or `set`.
	 * @param name - A column or item name, such as `paid_epoch`
	 * @returns The name part, such as `PaidEpoch`
	 */
	toMethodName(name: string): string {
		return name
			.split("_")
			.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
			.join("");
	},

	/**
	 * Compares two names without regard to case, like `Sheet.getBlock` and `List.getItem`.
	 */
	isSameName(name: string, otherName: string): boolean {
		return name.toLowerCase() === otherName.toLowerCase();
	},
};
