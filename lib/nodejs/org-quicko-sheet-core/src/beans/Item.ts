import { JSONObject, JSONValue } from '@org-quicko/core/types';
import { z } from 'zod';
import { ListUtils } from '../utils/ListUtils';
import { MethodName, NameUtils } from '../utils/NameUtils';
import type { List } from './List';

/**
 * One list item: an object with one key and its value.
 */
export type Item = JSONObject;

/**
 * Accepts any item.
 */
export const Item: z.ZodType<Item> = JSONObject;

/**
 * The items of one list: their schema, and a `valueOf` and an `add` method for each key,
 * like a generated list class. `add` returns a new list and does not change the list it gets.
 */
export type ItemDefinition<I extends Record<string, z.ZodType>> = {
  readonly schema: z.ZodType<Item>;
} & {
  [K in Extract<keyof I, string | number> as `valueOf${MethodName<`${K}`>}`]: (
    list: List,
  ) => z.output<I[K]> | undefined;
} & {
  [K in Extract<keyof I, string | number> as `add${MethodName<`${K}`>}`]: <L extends List>(
    list: L,
    value: z.output<I[K]>,
  ) => L;
};

/**
 * Defines the items of one list by their keys.
 *
 * Use `schema` for list items. It checks known keys without regard to case and keeps extra items.
 * Use `valueOfCurrency(list)` and `addCurrency(list, value)` to read and add items.
 *
 * @param items - Each item key mapped to the zod schema of its value
 */
export function defineItem<I extends Record<string, z.ZodType>>(items: I): ItemDefinition<I> {
  const keys = Object.keys(items);
  NameUtils.assertUniqueMethodNames(keys);
  const schemasByKey = new Map<string, z.ZodType>();
  for (const [key, schema] of Object.entries(items)) {
    const normalizedKey = key.toLowerCase();
    if (schemasByKey.has(normalizedKey)) {
      throw new Error(`List item key "${key}" matches another key without regard to case.`);
    }
    schemasByKey.set(normalizedKey, schema);
  }
  const schema = Item.refine(
    (item) => Object.keys(item).length === 1,
    'A list item must have exactly one key.',
  ).transform((item, ctx) => {
    const [[key, value]] = Object.entries(item);
    const valueSchema = schemasByKey.get(key.toLowerCase());
    if (!valueSchema) {
      return item;
    }

    const result = valueSchema.safeParse(value, { reportInput: true });
    if (result.success) {
      return { [key]: result.data };
    }

    for (const issue of result.error.issues as z.core.$ZodRawIssue[]) {
      ctx.issues.push({ ...issue, path: [key, ...(issue.path ?? [])] });
    }
    return z.NEVER;
  });

  const definition: Record<string, unknown> = { schema };
  keys.forEach((key) => {
    const methodName = NameUtils.toMethodName(key);
    definition[`valueOf${methodName}`] = (list: List) => {
      const item = ListUtils.getItem(list, key);
      return item === null ? undefined : Object.values(item)[0];
    };
    definition[`add${methodName}`] = (list: List, value: JSONValue) =>
      ListUtils.addItem(list, { [key]: value });
  });
  return definition as ItemDefinition<I>;
}
