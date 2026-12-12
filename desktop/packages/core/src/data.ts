/** sheet-json data documents. */

export interface WorkbookData {
  "@entity": "workbook"
  name: string
  sheets: SheetData[]
}

export interface SheetData {
  "@entity": "sheet"
  name: string
  blocks: BlockData[]
}

export type CellValue = string | number | boolean | null | Record<string, unknown> | unknown[]

export interface TableData {
  "@entity": "table"
  name: string
  header: string[]
  rows: CellValue[][]
}

export interface ListData {
  "@entity": "list"
  name: string
  items: Record<string, CellValue>[]
}

export type BlockData = TableData | ListData

export class SheetJsonError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "SheetJsonError"
  }
}

function isObject(v: unknown): v is Record<string, any> {
  return typeof v === "object" && v !== null && !Array.isArray(v)
}

/** Structural check of a sheet-json workbook; throws SheetJsonError with a precise message. */
export function parseWorkbookData(input: unknown): WorkbookData {
  if (!isObject(input)) throw new SheetJsonError("Workbook must be a JSON object.")
  if (input["@entity"] !== "workbook") throw new SheetJsonError('Expected "@entity": "workbook" at the top level.')
  if (typeof input.name !== "string") throw new SheetJsonError("Workbook is missing a string name.")
  if (!Array.isArray(input.sheets)) throw new SheetJsonError("Workbook is missing a sheets array.")
  input.sheets.forEach((sheet: any, si: number) => {
    if (!isObject(sheet) || sheet["@entity"] !== "sheet" || typeof sheet.name !== "string" || !Array.isArray(sheet.blocks)) {
      throw new SheetJsonError(`sheets[${si}] is not a valid sheet.`)
    }
    sheet.blocks.forEach((block: any, bi: number) => {
      const where = `sheets[${si}].blocks[${bi}]`
      if (!isObject(block) || typeof block.name !== "string") throw new SheetJsonError(`${where} is not a valid block.`)
      if (block["@entity"] === "table") {
        if (!Array.isArray(block.header) || !Array.isArray(block.rows)) {
          throw new SheetJsonError(`${where} (table) needs header and rows arrays.`)
        }
      } else if (block["@entity"] === "list") {
        if (!Array.isArray(block.items)) throw new SheetJsonError(`${where} (list) needs an items array.`)
      } else {
        throw new SheetJsonError(`${where} has unknown @entity "${String(block["@entity"])}".`)
      }
    })
  })
  return input as unknown as WorkbookData
}

export function parseWorkbookDataText(text: string): WorkbookData {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch (e) {
    throw new SheetJsonError(`Not valid JSON: ${(e as Error).message}`)
  }
  return parseWorkbookData(json)
}
