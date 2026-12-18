import { Sheet } from "../beans";

/**
 * Functions to read and change the blocks of a {@link Sheet}.
 *
 * @remarks
 * The functions change the sheet that you give. They do not make a copy.
 *
 * @example
 * ```ts
 * import { SheetUtil, TableUtil } from "@org-quicko/sheet";
 *
 * const sheet = SheetUtil.create("summary_sheet");
 * SheetUtil.addBlock(sheet, TableUtil.create("orders_table"));
 *
 * SheetUtil.getBlock(sheet, "orders_table"); // => the table
 * SheetUtil.getBlock(sheet, "totals_list"); // => null
 * ```
 */
export class SheetUtil {
	/**
	 * Creates a sheet with no blocks.
	 * @param name - The name of the sheet.
	 * @returns The new sheet.
	 */
	static create(name: string): Sheet {
		return { "@entity": "sheet", name, blocks: [] };
	}

	/**
	 * Gets all blocks of the sheet.
	 * @param sheet - The sheet to read.
	 * @returns The blocks.
	 */
	static getBlocks<S extends Sheet>(sheet: S): S["blocks"] {
		return sheet.blocks;
	}

	/**
	 * Gets a block by its index.
	 * @param sheet - The sheet to read.
	 * @param index - The index of the block.
	 * @returns The block.
	 *
	 * @throws {@link RangeError}
	 * Thrown when the index is out of bounds.
	 */
	static getBlock<S extends Sheet>(sheet: S, index: number): S["blocks"][number];

	/**
	 * Gets a block by its name.
	 * @param sheet - The sheet to read.
	 * @param name - The name of the block. Case is ignored.
	 * @returns The block, or null if the sheet does not have it.
	 */
	static getBlock<S extends Sheet>(sheet: S, name: string): S["blocks"][number] | null;

	static getBlock(sheet: Sheet, indexOrName: number | string): Sheet["blocks"][number] | null {
		if (typeof indexOrName === "string") {
			return sheet.blocks[SheetUtil.indexOf(sheet, indexOrName)] ?? null;
		}
		if (!(indexOrName >= 0 && indexOrName < sheet.blocks.length)) {
			throw new RangeError(`Index out of bounds: ${indexOrName}`);
		}
		return sheet.blocks[indexOrName];
	}

	/**
	 * Adds a block to the end of the sheet.
	 * @param sheet - The sheet to change.
	 * @param block - The block to add.
	 */
	static addBlock<S extends Sheet>(sheet: S, block: S["blocks"][number]): void {
		sheet.blocks.push(block);
	}

	/**
	 * Replaces the block that has the same name. Does nothing if the sheet does not have it.
	 * @param sheet - The sheet to change.
	 * @param block - The new block.
	 */
	static replaceBlock<S extends Sheet>(sheet: S, block: S["blocks"][number]): void {
		const index = SheetUtil.indexOf(sheet, block.name);
		if (index !== -1) {
			sheet.blocks[index] = block;
		}
	}

	/**
	 * Removes the block with the given name. Does nothing if the sheet does not have it.
	 * @param sheet - The sheet to change.
	 * @param name - The name of the block. Case is ignored.
	 */
	static removeBlock(sheet: Sheet, name: string): void {
		const index = SheetUtil.indexOf(sheet, name);
		if (index !== -1) {
			sheet.blocks.splice(index, 1);
		}
	}

	/** Gets the index of the block with the given name, or -1. Case is ignored. */
	private static indexOf(sheet: Sheet, name: string): number {
		const target = name.toLowerCase();
		return sheet.blocks.findIndex((block) => block.name.toLowerCase() === target);
	}
}
