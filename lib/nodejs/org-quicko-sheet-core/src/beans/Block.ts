import { z } from 'zod';
import { List } from './List';
import { Table } from './Table';
import { defineNamedEntities } from './defineNamedEntities';

/**
 * Accepts any table or list block, chosen by `@entity`, like `Block`.
 */
export const Block = z.discriminatedUnion('@entity', [Table, List]);

/**
 * A table or list block as plain JSON.
 */
export type Block = z.infer<typeof Block>;

/**
 * Uses a named schema for each known block and the base block schema for extra blocks.
 */
export function defineBlocks(schemas: Record<string, z.ZodType<Block>>) {
  return defineNamedEntities(Block, schemas);
}
