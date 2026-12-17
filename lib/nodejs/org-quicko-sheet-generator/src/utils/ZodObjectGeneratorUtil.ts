import path from 'path';
import { isDeepStrictEqual } from 'node:util';
import { JsonSchema } from '../beans/JsonSchema';
import { FileUtil } from './FileUtil';
import { GeneratorUtil } from './GeneratorUtil';
import { SchemaRefResolverUtil } from './SchemaRefResolverUtil';

type NamedBean = {
  name: string;
  className: string;
};

type Block = NamedBean & {
  schema: JsonSchema;
  entity: 'table' | 'list';
  isCommon: boolean;
};

type Sheet = NamedBean & { blocks: Block[] };

/**
 * Generates zod beans from a workbook JSON Schema, for `@org-quicko/sheet`.
 *
 * It writes PascalCase beans in kebab-case folders. Each workbook, sheet, table, and list is a Zod schema
 * and a type with the same name: `OrdersTable.parse(json)` returns an `OrdersTable`.
 * Next to each bean, a util such as `OrdersSheetUtil` has the typed methods of the generated
 * class, such as `getOrdersTable(sheet)`. Write methods change the input in place.
 * It writes no mixins, because zod beans do not use `class-transformer`.
 */
export class ZodObjectGeneratorUtil {
  /**
   * Generates zod beans from a JSON Schema.
   * @param schema - The JSON Schema of the workbook
   * @param outputDir - The directory to write the generated files to
   */
  public static generate(schema: JsonSchema, outputDir: string): void {
    const workbookDir = path.join(outputDir, 'workbook');
    const sheetsDir = path.join(outputDir, 'sheets');
    const tablesDir = path.join(outputDir, 'tables');
    const listsDir = path.join(outputDir, 'lists');

    const sheetsSchema = schema.properties?.sheets;
    if (!sheetsSchema || sheetsSchema.type !== 'array' || !sheetsSchema.items) {
      throw new Error(`Invalid JSON Schema: "sheets" definition not found or malformed.`);
    }
    const sheetSchemas: JsonSchema[] = (sheetsSchema.items.oneOf || [sheetsSchema.items]).map(
      (sheet: JsonSchema) => SchemaRefResolverUtil.resolveIfRef(sheet, schema)!,
    );

    const sheets = sheetSchemas.map((sheetSchema) => {
      const name = GeneratorUtil.getFirstEnum(sheetSchema, 'name');
      return {
        name,
        className: this.className(name, 'Sheet'),
        blocks: this.getBlocks(schema, sheetSchema),
      };
    });
    this.validateNames(GeneratorUtil.getFirstEnum(schema, 'name'), sheets);
    const blocks = this.collectBlocks(sheets);

    this.generateWorkbook(schema, sheets, workbookDir);
    sheets.forEach((sheet) => this.generateSheet(sheet, sheetsDir));
    blocks.forEach((block) =>
      block.entity === 'table'
        ? this.generateTable(block, tablesDir)
        : this.generateList(block, listsDir),
    );

    this.generateIndexFile(outputDir, [workbookDir, sheetsDir, tablesDir, listsDir]);
  }

  /**
   * Converts the JSON Schema of one cell or item value to zod code.
   * Uses its `type`, `null` in its `type`, and `enum` for a string.
   * @param valueSchema - The JSON Schema of the value
   * @returns The zod code, such as `z.string().nullable()`
   */
  public static toZod(valueSchema: JsonSchema | undefined): string {
    const types = ([] as unknown[]).concat(valueSchema?.type ?? []).map(String);
    const nullable = types.includes('null');
    const zodTypes = types
      .filter((type) => type !== 'null')
      .map((type) => {
        if (type === 'string' && valueSchema?.enum?.length) {
          return `z.enum([${valueSchema.enum.map((value) => GeneratorUtil.quote(String(value))).join(', ')}])`;
        }
        const zodType: Record<string, string> = {
          string: 'z.string()',
          number: 'z.number()',
          integer: 'z.number()',
          epoch: 'z.number()',
          long: 'z.number()',
          boolean: 'z.boolean()',
          object: 'z.record(z.string(), z.json())',
          array: 'z.array(z.json())',
        };
        return zodType[type] ?? 'z.json()';
      });

    if (zodTypes.length === 0) {
      return nullable ? 'z.null()' : 'z.json()';
    }
    const zod = zodTypes.length === 1 ? zodTypes[0] : `z.union([${zodTypes.join(', ')}])`;
    return nullable ? `${zod}.nullable()` : zod;
  }

  private static getBlocks(rootSchema: JsonSchema, sheetSchema: JsonSchema): Block[] {
    const blocksSchema = SchemaRefResolverUtil.resolveIfRef(
      sheetSchema.properties?.blocks,
      rootSchema,
    );
    if (!blocksSchema || blocksSchema.type !== 'array') {
      throw new Error(`Invalid JSON Schema: "blocks" definition not found or malformed.`);
    }
    const blockOneOf = SchemaRefResolverUtil.resolveIfRef(blocksSchema.items, rootSchema)?.oneOf;
    if (!Array.isArray(blockOneOf)) {
      throw new Error(`Invalid JSON Schema: "blocks.items.oneOf" not found or not an array.`);
    }

    return blockOneOf.map((block: JsonSchema) => {
      const schema = SchemaRefResolverUtil.resolveIfRef(block, rootSchema)!;
      const name = GeneratorUtil.getFirstEnum(schema, 'name');
      const entity = GeneratorUtil.getFirstEnum(schema, '@entity') === 'list' ? 'list' : 'table';
      const className = this.className(name, entity === 'list' ? 'List' : 'Table');
      return { schema, name, entity, className, isCommon: Boolean(block.$ref) };
    });
  }

  private static entityArray(entities: { className: string }[]): string {
    const names = entities.map(({ className }) => className);
    if (!names.length) return 'z.array(z.never())';
    if (names.length === 1) return `z.array(${names[0]})`;
    return `z.array(z.discriminatedUnion('name', [${names.join(', ')}]))`;
  }

  private static generateWorkbook(schema: JsonSchema, sheets: Sheet[], workbookDir: string): void {
    const name = GeneratorUtil.getFirstEnum(schema, 'name');
    const className = this.className(name, 'Workbook');
    const methods = [
      `    create: (): ${className} => ({
        '@entity': 'workbook',
        name: ${GeneratorUtil.quote(name)},
        sheets: [${sheets.map((sheet) => `${sheet.className}Util.create()`).join(', ')}],
    }),`,
      ...sheets.map(
        (
          sheet,
        ) => `    get${this.beanMethodName(sheet.name)}: (workbook: ${className}) => WorkbookUtils.getSheet<${sheet.className}>(workbook, ${GeneratorUtil.quote(sheet.name)}),

    add${this.beanMethodName(sheet.name)}: (workbook: ${className}, sheet: ${sheet.className}) => WorkbookUtils.addSheet(workbook, sheet),`,
      ),
    ];

    const content = `${GeneratorUtil.AUTO_GEN_COMMENT}import { Workbook, WorkbookUtils } from '@org-quicko/sheet';
import { z } from 'zod';
${sheets.map((sheet) => `import { ${sheet.className}, ${sheet.className}Util } from '../sheets/${this.folderName(sheet.name)}/${sheet.className}';`).join('\n')}

export const ${className} = Workbook.extend({
    name: z.literal(${GeneratorUtil.quote(name)}),
    sheets: ${this.entityArray(sheets)},
});

export type ${className} = z.infer<typeof ${className}>;
${this.util(className, methods)}`;
    FileUtil.write(path.join(workbookDir, `${className}.ts`), content);
  }

  private static generateSheet({ name, className, blocks }: Sheet, sheetsDir: string): void {
    const imports = blocks.map(
      (block) =>
        `import { ${block.className}, ${block.className}Util } from '../../${this.blockDir(block)}/${block.className}';`,
    );
    const methods = [
      `    create: (): ${className} => ({
        '@entity': 'sheet',
        name: ${GeneratorUtil.quote(name)},
        blocks: [${blocks.map((block) => `${block.className}Util.create()`).join(', ')}],
    }),`,
      ...blocks.map(
        (
          block,
        ) => `    get${this.beanMethodName(block.name)}: (sheet: ${className}) => SheetUtils.getBlock<${block.className}>(sheet, ${GeneratorUtil.quote(block.name)}),

    add${this.beanMethodName(block.name)}: (sheet: ${className}, ${block.entity}: ${block.className}) => SheetUtils.addBlock(sheet, ${block.entity}),`,
      ),
    ];

    const content = `${GeneratorUtil.AUTO_GEN_COMMENT}import { Sheet, SheetUtils } from '@org-quicko/sheet';
import { z } from 'zod';
${[...new Set(imports)].join('\n')}

export const ${className} = Sheet.extend({
    name: z.literal(${GeneratorUtil.quote(name)}),
    blocks: ${this.entityArray(blocks)},
});

export type ${className} = z.infer<typeof ${className}>;
${this.util(className, methods)}`;
    FileUtil.write(path.join(sheetsDir, this.folderName(name), `${className}.ts`), content);
  }

  private static generateTable(block: Block, tablesDir: string): void {
    const rowClassName = block.className.replace(/Table$/, 'Row');
    const header = this.getHeader(block.schema);
    const cellSchemas = block.schema.properties?.rows?.items?.items ?? [];
    const cells = header.map((_, index) => {
      const schema = this.toZod(cellSchemas[index]);
      return schema.endsWith('.nullable()') ? schema : `${schema}.nullable()`;
    });
    const accessors = header.map((column, index) => {
      const method = this.fieldMethodName(column);
      const key = (prefix: string) => /^\w*$/.test(method) ? prefix + method : GeneratorUtil.quote(prefix + method);
      return `    ${key('get')}(row: ${rowClassName}) {
        return row[${index}];
    },

    ${key('set')}(row: ${rowClassName}, value: ${rowClassName}[${index}]): void {
        row[${index}] = value;
    },`;
    });
    const row = `${GeneratorUtil.AUTO_GEN_COMMENT}import { z } from 'zod';

export const ${rowClassName} = z.tuple([
${cells.map((cell) => `    ${cell},`).join('\n')}
]);

export type ${rowClassName} = z.infer<typeof ${rowClassName}>;

export const ${rowClassName}Util = {
${accessors.join('\n\n')}
};
`;
    const methods = [
      `    create: (): ${block.className} => ({
        '@entity': 'table',
        name: ${GeneratorUtil.quote(block.name)},
        header: [...header],
        rows: [],
    }),`,
      `    getRow: (table: ${block.className}, index: number) => TableUtils.getRow(table, index),`,
      `    addRow: (table: ${block.className}, row: ${rowClassName}) => TableUtils.addRow(table, row),`,
      `    replaceRow: (table: ${block.className}, index: number, row: ${rowClassName}) => TableUtils.replaceRow(table, index, row),`,
    ];
    const table = `${GeneratorUtil.AUTO_GEN_COMMENT}import { Table, TableUtils } from '@org-quicko/sheet';
import { z } from 'zod';
import { ${rowClassName} } from './${rowClassName}';

const header: string[] = [${header.map((column) => GeneratorUtil.quote(column)).join(', ')}];

export const ${block.className} = Table.extend({
    name: z.literal(${GeneratorUtil.quote(block.name)}),
    header: Table.shape.header.refine(
        (input) => input.length === header.length && header.every((column, index) => column === input[index]),
        'Table header must match the schema columns in order.',
    ),
    rows: z.array(${rowClassName}),
});

export type ${block.className} = z.infer<typeof ${block.className}>;
${this.util(block.className, methods)}`;
    const directory = path.join(
      tablesDir,
      block.isCommon ? 'common' : '',
      this.folderName(block.name),
    );
    FileUtil.write(path.join(directory, `${rowClassName}.ts`), row);
    FileUtil.write(path.join(directory, `${block.className}.ts`), table);
  }

  private static generateList(block: Block, listsDir: string): void {
    const itemsName = `${block.className}Items`;
    const properties = this.getItemProperties(block.schema);
    const items = Object.entries(properties).map(
      ([key, valueSchema]) => `    [${GeneratorUtil.quote(key)}]: ${this.toZod(valueSchema)},`,
    );
    const methods = [
      `    create: (): ${block.className} => ({
        '@entity': 'list',
        name: ${GeneratorUtil.quote(block.name)},
        items: [],
    }),`,
      ...Object.keys(properties).flatMap((key) => {
        const methodName = this.fieldMethodName(key);
        const get = GeneratorUtil.quote(`get${methodName}`);
        const set = GeneratorUtil.quote(`set${methodName}`);
        return [
          `    [${get}]: (list: ${block.className}) => {
        const item = ListUtils.getItem(list, ${GeneratorUtil.quote(key)});
        return item ? Object.values(item)[0] as z.output<typeof ${itemsName}[${GeneratorUtil.quote(key)}]> : null;
    },`,
          `    [${set}]: (list: ${block.className}, value: z.output<typeof ${itemsName}[${GeneratorUtil.quote(key)}]>) => {
        const item = ListUtils.getItem(list, ${GeneratorUtil.quote(key)});
        return item
            ? ListUtils.replaceItem(list, { [Object.keys(item)[0]]: value })
            : ListUtils.addItem(list, { [${GeneratorUtil.quote(key)}]: value });
    },`,
        ];
      }),
    ];

    const content =
      items.length === 0
        ? `${GeneratorUtil.AUTO_GEN_COMMENT}import { List } from '@org-quicko/sheet';
import { z } from 'zod';

export const ${block.className} = List.extend({
    name: z.literal(${GeneratorUtil.quote(block.name)}),
});

export type ${block.className} = z.infer<typeof ${block.className}>;
${this.util(block.className, methods)}`
        : `${GeneratorUtil.AUTO_GEN_COMMENT}import { Item, List, ListUtils } from '@org-quicko/sheet';
import { z } from 'zod';

const ${itemsName} = {
${items.join('\n')}
};
const schemas = new Map<string, z.ZodType<z.core.util.JSONType>>(
    Object.entries(${itemsName}).map(([key, schema]) => [key.toLowerCase(), schema]),
);

export const ${block.className} = List.extend({
    name: z.literal(${GeneratorUtil.quote(block.name)}),
    items: z.array(Item.transform((item, ctx) => {
        const keys = Object.keys(item);
        if (keys.length !== 1) {
            ctx.addIssue('A list item must have exactly one key.');
            return z.NEVER;
        }
        const [key] = keys;
        const schema = schemas.get(key.toLowerCase());
        if (!schema) return item;
        const result = schema.safeParse(item[key]);
        if (result.success) return { [key]: result.data };
        for (const issue of result.error.issues) ctx.addIssue({ ...issue, path: [key, ...issue.path] });
        return z.NEVER;
    })),
});

export type ${block.className} = z.infer<typeof ${block.className}>;
${this.util(block.className, methods)}`;
    const directory = path.join(
      listsDir,
      block.isCommon ? 'common' : '',
      this.folderName(block.name),
    );
    FileUtil.write(path.join(directory, `${block.className}.ts`), content);
  }

  private static blockDir(block: Block): string {
    return `${block.entity === 'table' ? 'tables' : 'lists'}${block.isCommon ? '/common' : ''}/${this.folderName(block.name)}`;
  }

  /**
   * Writes the util of one bean, such as `OrdersSheetUtil`.
   */
  private static util(className: string, methods: string[]): string {
    return `
/**
 * Operations on \`${className}\` data.
 * Write methods change the input in place.
 */
export const ${className}Util = {
${methods.join('\n\n')}
};
`;
  }

  private static methodName(name: string): string {
    return GeneratorUtil.toPascalCase(name);
  }

  private static getHeader(schema: JsonSchema): string[] {
    const items = schema.properties?.header?.items;
    return Array.isArray(items) ? items.map((item: JsonSchema) => item.enum?.[0] ?? '') : [];
  }

  private static getItemProperties(schema: JsonSchema): Record<string, JsonSchema> {
    return schema.properties?.items?.items?.properties ?? {};
  }

  private static fieldMethodName(name: string): string {
    return name
      .split(/[_.@-]/)
      .map((part) => GeneratorUtil.capitalize(part))
      .join('');
  }

  private static validateNames(workbookName: string, sheets: Sheet[]): void {
    const beans = [...sheets, ...sheets.flatMap((sheet) => sheet.blocks)];
    this.assertUniqueNames(beans, (bean) => bean.className, true);
    this.assertUniqueNames(
      [{ name: workbookName }, ...beans],
      (bean) => this.localName(bean.name),
      true,
    );
    this.assertUniqueNames(sheets, (sheet) => `get${this.beanMethodName(sheet.name)}`);
    for (const sheet of sheets) {
      this.assertUniqueNames(sheet.blocks, (block) => `get${this.beanMethodName(block.name)}`);
      for (const block of sheet.blocks) {
        const fields =
          block.entity === 'table'
            ? this.getHeader(block.schema)
            : Object.keys(this.getItemProperties(block.schema));
        this.assertUniqueNames(
          fields.map((name) => ({ name })),
          (field) => `get${this.fieldMethodName(field.name)}`,
        );
      }
    }
  }

  private static assertUniqueNames<T extends { name: string }>(
    beans: T[],
    generatedName: (bean: T) => string,
    allowRepeatedNames = false,
  ): void {
    const names = new Map<string, string>();
    for (const bean of beans) {
      const symbol = generatedName(bean);
      const key = symbol.toLowerCase();
      const previousName = names.get(key);
      if (previousName !== undefined && (!allowRepeatedNames || previousName !== bean.name)) {
        throw new Error(
          `Generated name "${symbol}" conflicts for "${previousName}" and "${bean.name}".`,
        );
      }
      names.set(key, bean.name);
    }
  }

  private static collectBlocks(sheets: Sheet[]): Block[] {
    const definitions = new Map<string, { block: Block; sheetName: string }>();
    for (const sheet of sheets) {
      sheet.blocks = sheet.blocks.map((block) => {
        const previous = definitions.get(block.className);
        if (!previous) {
          definitions.set(block.className, { block, sheetName: sheet.name });
          return block;
        }

        if (!isDeepStrictEqual(previous.block.schema, block.schema)) {
          throw new Error(
            `Block "${block.name}" has different definitions in sheets "${previous.sheetName}" and "${sheet.name}".`,
          );
        }

        previous.block.isCommon ||= block.isCommon;
        return previous.block;
      });
    }
    return [...definitions.values()].map(({ block }) => block);
  }

  private static localName(name: string): string {
    return name.slice(name.lastIndexOf('.') + 1);
  }

  private static folderName(name: string): string {
    return GeneratorUtil.toKebabCase(this.localName(name));
  }

  private static beanMethodName(name: string): string {
    return this.methodName(this.localName(name));
  }

  private static className(name: string, suffix: string): string {
    const pascalName = this.beanMethodName(name);
    return GeneratorUtil.sanitizeName(
      /^\d/.test(pascalName) ? `_${pascalName}` : pascalName,
      suffix,
    );
  }

  /**
   * Writes an index file that exports every generated file.
   */
  private static generateIndexFile(outputDir: string, folders: string[]): void {
    const exports = folders
      .flatMap((folder) => FileUtil.getAllFiles(folder))
      .filter((file) => file.endsWith('.ts'))
      .map(
        (file) =>
          `export * from './${path.relative(outputDir, file).replace(/\\/g, '/').replace(/\.ts$/, '')}';`,
      )
      .sort();
    FileUtil.write(
      path.join(outputDir, 'index.ts'),
      `${GeneratorUtil.AUTO_GEN_COMMENT}${exports.join('\n')}\n`,
    );
  }
}
