/** Indexes and dynamic names retain the union. Literal names select matching members. */
export type LookupResult<T extends { name: string }, K extends string | number> =
  K extends string
    ? string extends K
      ? T
      : T extends { name: infer N extends string }
        ? Lowercase<K> extends Lowercase<N> ? T : never
        : never
    : T;
