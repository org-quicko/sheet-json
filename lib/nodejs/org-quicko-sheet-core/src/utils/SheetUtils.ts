import type { Block } from '../beans/Block';
import type { Sheet } from '../beans/Sheet';
import type { LookupResult } from './LookupResult';
import { NameUtils } from './NameUtils';

/**
 * Looks up a block by index or case-insensitive name.
 * @returns The matching block, or `null` for a missing name.
 * @throws `RangeError` for an invalid index.
 */
function getBlock<S extends Sheet, K extends string | number>(
  sheet: S,
  indexOrName: K,
): LookupResult<S['blocks'][number], K> | null;
function getBlock<B extends Block>(sheet: Sheet, indexOrName: string | number): B | null;
function getBlock(sheet: Sheet, indexOrName: string | number): Block | null {
  if (typeof indexOrName === 'number') {
    if (!Number.isInteger(indexOrName) || indexOrName < 0 || indexOrName >= sheet.blocks.length) {
      throw new RangeError(`Index out of bounds: ${indexOrName}`);
    }
    return sheet.blocks[indexOrName];
  }
  return sheet.blocks.find((block) => NameUtils.isSameName(block.name, indexOrName)) ?? null;
}

export const SheetUtils = {
  getBlock,

  addBlock<S extends Sheet>(sheet: S, block: S['blocks'][number]): void {
    sheet.blocks.push(block);
  },

  /**
   * Replaces the block with the same name. If there is no such block, the sheet stays the same.
   */
  replaceBlock<S extends Sheet>(sheet: S, block: S['blocks'][number]): void {
    const index = sheet.blocks.findIndex((current) => NameUtils.isSameName(current.name, block.name));
    if (index !== -1) sheet.blocks[index] = block;
  },

  /**
   * Removes the first block with the name. If there is no such block, the sheet stays the same.
   */
  removeBlock<S extends Sheet>(sheet: S, name: string): void {
    const index = sheet.blocks.findIndex((block) => NameUtils.isSameName(block.name, name));
    if (index !== -1) sheet.blocks.splice(index, 1);
  },
};
