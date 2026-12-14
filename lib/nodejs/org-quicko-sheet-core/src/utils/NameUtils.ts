type NameSeparator = '_' | '.' | '-' | '@';
type MethodParts<
  S extends string,
  Part extends string = '',
> = S extends `${infer First}${infer Rest}`
  ? First extends NameSeparator
    ? `${Capitalize<Part>}${MethodParts<Rest>}`
    : MethodParts<Rest, `${Part}${First}`>
  : Capitalize<Part>;

/**
 * The part of a method name after `get`, `set`, `valueOf` or `add`. `paid_epoch` gives
 * `PaidEpoch`, the same name the generator uses for class methods.
 */
export type MethodName<S extends string> = string extends S ? string : MethodParts<S>;

export const NameUtils = {
  /**
   * Converts a wire name to the part of a method name after `get` or `set`.
   * @param name - A column or item name, such as `paid_epoch`
   * @returns The name part, such as `PaidEpoch`
   */
  toMethodName(name: string): string {
    return name
      .split(/[_.@-]/)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join('');
  },

  /**
   * Rejects two wire names that would create the same method.
   */
  assertUniqueMethodNames(names: string[]): void {
    const namesByMethod = new Map<string, string>();
    for (const name of names) {
      const method = NameUtils.toMethodName(name);
      const previousName = namesByMethod.get(method);
      if (previousName !== undefined) {
        throw new Error(`Accessor "${method}" conflicts for "${previousName}" and "${name}".`);
      }
      namesByMethod.set(method, name);
    }
  },

  /**
   * Compares two names without regard to case, like `Sheet.getBlock` and `List.getItem`.
   */
  isSameName(name: string, otherName: string): boolean {
    return name.toLowerCase() === otherName.toLowerCase();
  },
};
