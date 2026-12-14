import type { Block } from '../beans/Block';
import type { Sheet } from '../beans/Sheet';
import { NameUtils } from './NameUtils';

/**
 * The methods of `Sheet`, for a sheet in plain JSON.
 * Names match without regard to case. No method changes the sheet it gets.
 * A method that changes data returns a new sheet.
 */
export const SheetUtils = {
  getBlocks<S extends Sheet>(sheet: S): S['blocks'] {
    return sheet.blocks;
  },

  /**
   * Gets a block by its index or its name. Pass the block's type to get it typed:
   * `SheetUtils.getBlock<PaymentTable>(sheet, "payment_table")`.
   * @returns The block, or `null` if no block has the name.
   * @throws `RangeError` if the index is out of bounds.
   */
  getBlock<B extends Block = Block>(sheet: Sheet, indexOrName: number | string): B | null {
    if (typeof indexOrName === 'number') {
      if (!Number.isInteger(indexOrName) || indexOrName < 0 || indexOrName >= sheet.blocks.length) {
        throw new RangeError(`Index out of bounds: ${indexOrName}`);
      }
      return sheet.blocks[indexOrName] as B;
    }
    return (
      (sheet.blocks.find((block) => NameUtils.isSameName(block.name, indexOrName)) as B) ?? null
    );
  },

  addBlock<S extends Sheet>(sheet: S, block: S['blocks'][number]): S {
    return { ...sheet, blocks: [...sheet.blocks, block] };
  },

  /**
   * Replaces the block with the same name. If there is no such block, the sheet stays the same.
   */
  replaceBlock<S extends Sheet>(sheet: S, block: S['blocks'][number]): S {
    return {
      ...sheet,
      blocks: sheet.blocks.map((currentBlock) =>
        NameUtils.isSameName(currentBlock.name, block.name) ? block : currentBlock,
      ),
    };
  },

  /**
   * Removes the first block with the name. If there is no such block, the sheet stays the same.
   */
  removeBlock<S extends Sheet>(sheet: S, name: string): S {
    const index = sheet.blocks.findIndex((block) => NameUtils.isSameName(block.name, name));
    return index === -1
      ? sheet
      : { ...sheet, blocks: sheet.blocks.filter((_, blockIndex) => blockIndex !== index) };
  },

  length(sheet: Sheet): number {
    return sheet.blocks.length;
  },
};
