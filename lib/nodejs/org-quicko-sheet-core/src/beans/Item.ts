import { z } from 'zod';
import { ListUtils } from '../utils/ListUtils';
import { MethodName, NameUtils } from '../utils/NameUtils';
import type { List } from './List';

/**
 * One list item: an object with one key and its value.
 */
export type Item = Record<string, z.core.util.JSONType>;

/**
 * Accepts any item.
 */
export const Item: z.ZodType<Item> = z.record(z.string(), z.json());

/**
 * The methods of one list type: a getter and a setter for each item key.
 * A setter returns a new list and does not change the list it gets.
 */
export type ItemUtil<I extends Record<string, z.ZodType>> = {
  [K in Extract<keyof I, string | number> as `get${MethodName<`${K}`>}`]: (
    list: List,
  ) => z.output<I[K]> | null;
} & {
  [K in Extract<keyof I, string | number> as `set${MethodName<`${K}`>}`]: <L extends List>(
    list: L,
    value: z.output<I[K]>,
  ) => L;
};

/**
 * The items of one list: their schema and their util.
 */
export type ItemDefinition<I extends Record<string, z.ZodType>> = {
  readonly schema: z.ZodType<Item>;
  readonly util: ItemUtil<I>;
};

/**
 * Defines the items of one list by their keys.
 *
 * Use `schema` for list items. It checks known keys without regard to case and keeps extra items.
 * Use `util.getCurrency(list)` to read a value, and `util.setCurrency(list, value)` to replace
 * the item or add it if the list does not have it.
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

  const util: Record<string, unknown> = {};
  keys.forEach((key) => {
    const methodName = NameUtils.toMethodName(key);
    util[`get${methodName}`] = (list: List) => {
      const item = ListUtils.getItem(list, key);
      return item === null ? null : Object.values(item)[0];
    };
    util[`set${methodName}`] = (list: List, value: z.core.util.JSONType) => {
      const item = ListUtils.getItem(list, key);
      return item === null
        ? ListUtils.addItem(list, { [key]: value })
        : ListUtils.replaceItem(list, { [Object.keys(item)[0]]: value });
    };
  });
  return { schema, util } as unknown as ItemDefinition<I>;
}
