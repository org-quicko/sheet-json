import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ZodObjectGeneratorUtil } from '../src/utils';

const PACKAGE_DIR = path.resolve(__dirname, '..');

/** Reads a workbook JSON Schema, as json-to-schema or excel-to-schema writes it. */
function schema(name: string) {
  return JSON.parse(
    fs.readFileSync(path.join(__dirname, 'fixtures', `${name}.schema.json`), 'utf-8'),
  );
}

// A sheet-json workbook, as orders_workbook.schema.json describes it
// Typed loosely, so a test can change a cell, a header or a row to any JSON.
const ORDERS_JSON: Record<string, any> = {
  name: 'orders_workbook',
  '@entity': 'workbook',
  sheets: [
    {
      name: 'orders_sheet',
      '@entity': 'sheet',
      blocks: [
        {
          name: 'orders_table',
          '@entity': 'table',
          header: ['order_id', 'amount', 'is_paid'],
          rows: [['ORD-1', 250.5, true]],
        },
        {
          name: 'summary_list',
          '@entity': 'list',
          items: [{ total_orders: 1 }, { generated_by: 'system' }],
        },
      ],
    },
  ],
};

describe('ZodObjectGeneratorUtil', () => {
  // Inside the package, so the generated imports resolve from its node_modules when the test loads them.
  let zodDir: string;

  beforeEach(() => {
    zodDir = fs.mkdtempSync(path.join(PACKAGE_DIR, '.zod-generated-'));
  });

  afterEach(() => {
    fs.rmSync(zodDir, { recursive: true, force: true });
  });

  async function generateOrders(): Promise<Record<string, any>> {
    ZodObjectGeneratorUtil.generate(schema('orders_workbook'), zodDir);
    return import(path.join(zodDir, 'index.ts'));
  }

  it('writes the beans in the same files as the classes, without mixins', async () => {
    await generateOrders();

    for (const file of [
      'workbook/OrdersWorkbook.ts',
      'sheets/orders-sheet/OrdersSheet.ts',
      'tables/orders-table/OrdersTable.ts',
      'tables/orders-table/OrdersRow.ts',
      'lists/summary-list/SummaryList.ts',
    ]) {
      expect(fs.existsSync(path.join(zodDir, file))).toBe(true);
    }
    expect(fs.existsSync(path.join(zodDir, 'mixins'))).toBe(false);
  });

  it('uses the last part of namespaced names for beans, folders, and methods', async () => {
    const definition = schema('orders_workbook');
    const sheet = definition.properties.sheets.items.oneOf[0];
    const table = sheet.properties.blocks.items.oneOf[0];
    definition.properties.name.enum[0] = 'pro.quicko.workspace.member_workspace_workbook';
    sheet.properties.name.enum[0] = 'pro.quicko.workspace.ConferenceParticipantsSheet';
    table.properties.name.enum[0] = 'pro.quicko.workspace.member_workspace_table';
    table.properties.header.items[0].enum[0] = '@entity';
    ZodObjectGeneratorUtil.generate(definition, zodDir);

    const { ConferenceParticipantsSheetUtil } = await import(
      path.join(zodDir, 'sheets/conference-participants-sheet/ConferenceParticipantsSheet.ts')
    );
    const { MemberWorkspaceRowUtil } = await import(
      path.join(zodDir, 'tables/member-workspace-table/MemberWorkspaceRow.ts')
    );
    const { MemberWorkspaceWorkbook, MemberWorkspaceWorkbookUtil } = await import(
      path.join(zodDir, 'index.ts')
    );
    const parsed = MemberWorkspaceWorkbook.parse({
      ...ORDERS_JSON,
      name: 'pro.quicko.workspace.member_workspace_workbook',
      sheets: [
        {
          ...ORDERS_JSON.sheets[0],
          name: 'pro.quicko.workspace.ConferenceParticipantsSheet',
          blocks: [
            {
              ...ORDERS_JSON.sheets[0].blocks[0],
              name: 'pro.quicko.workspace.member_workspace_table',
              header: ['@entity', 'amount', 'is_paid'],
            },
          ],
        },
      ],
    });
    const participants = MemberWorkspaceWorkbookUtil.getConferenceParticipantsSheet(parsed);
    const members = ConferenceParticipantsSheetUtil.getMemberWorkspaceTable(participants);

    expect(members.name).toBe('pro.quicko.workspace.member_workspace_table');
    expect(MemberWorkspaceRowUtil.getEntity(members.rows[0])).toBe('ORD-1');
  });

  it('reports both wire names when two tables in different sheets get the same bean name', () => {
    const definition = schema('orders_workbook');
    const sheets = definition.properties.sheets.items.oneOf;
    const secondSheet = structuredClone(sheets[0]);
    secondSheet.properties.name.enum[0] = 'archived_orders_sheet';
    sheets[0].properties.blocks.items.oneOf[0].properties.name.enum[0] = 'active.member_table';
    secondSheet.properties.blocks.items.oneOf[0].properties.name.enum[0] = 'archive.member_table';
    sheets.push(secondSheet);

    expect(() => ZodObjectGeneratorUtil.generate(definition, zodDir)).toThrow(
      /MemberTable.*active\.member_table.*archive\.member_table/,
    );
    expect(fs.readdirSync(zodDir)).toEqual([]);
  });

  it('reports a reused table name with different definitions before it writes files', () => {
    const definition = schema('orders_workbook');
    const sheets = definition.properties.sheets.items.oneOf;
    const secondSheet = structuredClone(sheets[0]);
    secondSheet.properties.name.enum[0] = 'archived_orders_sheet';
    secondSheet.properties.blocks.items.oneOf[0].properties.header.items[0].enum[0] =
      'archived_order_id';
    sheets.push(secondSheet);

    expect(() => ZodObjectGeneratorUtil.generate(definition, zodDir)).toThrow(
      /orders_table.*orders_sheet.*archived_orders_sheet/,
    );
    expect(fs.readdirSync(zodDir)).toEqual([]);
  });

  it('reports a shared last name part even when the beans have different suffixes', () => {
    const definition = schema('orders_workbook');
    const sheet = definition.properties.sheets.items.oneOf[0];
    const table = sheet.properties.blocks.items.oneOf[0];
    sheet.properties.name.enum[0] = 'active.members';
    table.properties.name.enum[0] = 'archive.members';

    expect(() => ZodObjectGeneratorUtil.generate(definition, zodDir)).toThrow(
      /members.*active\.members.*archive\.members/,
    );
    expect(fs.readdirSync(zodDir)).toEqual([]);
  });

  it('uses the same definition for an inline table and a reference to it', async () => {
    const definition = schema('orders_workbook');
    const sheets = definition.properties.sheets.items.oneOf;
    const table = sheets[0].properties.blocks.items.oneOf[0];
    const secondSheet = structuredClone(sheets[0]);
    secondSheet.properties.name.enum[0] = 'archived_orders_sheet';
    secondSheet.properties.blocks.items.oneOf = [{ $ref: '#/definitions/orders_table' }];
    definition.definitions = { orders_table: table };
    sheets.push(secondSheet);

    ZodObjectGeneratorUtil.generate(definition, zodDir);
    const { OrdersWorkbookUtil, OrdersWorkbook } = await import(path.join(zodDir, 'index.ts'));
    const workbook = OrdersWorkbook.parse(OrdersWorkbookUtil.create());

    expect(
      workbook.sheets.map((sheet: { blocks: { name: string }[] }) => sheet.blocks[0].name),
    ).toEqual(['orders_table', 'orders_table']);
    expect(fs.existsSync(path.join(zodDir, 'tables/orders-table/OrdersTable.ts'))).toBe(false);
  });

  it('rejects column and item definitions that would share a method', () => {
    const definition = schema('orders_workbook');
    const [table, list] = definition.properties.sheets.items.oneOf[0].properties.blocks.items.oneOf;
    const header = table.properties.header.items;
    header[1].enum[0] = 'order-id';

    expect(() => ZodObjectGeneratorUtil.generate(definition, zodDir)).toThrow(
      /getOrderId.*order_id.*order-id/,
    );

    header[1].enum[0] = 'amount';
    list.properties.items.items.properties['total-orders'] = { type: 'number' };

    expect(() => ZodObjectGeneratorUtil.generate(definition, zodDir)).toThrow(
      /getTotalOrders.*total_orders.*total-orders/,
    );
    expect(fs.readdirSync(zodDir)).toEqual([]);
  });

  it('keeps a numeric column in its original header position', async () => {
    const definition = schema('orders_workbook');
    const tableSchema =
      definition.properties.sheets.items.oneOf[0].properties.blocks.items.oneOf[0];
    tableSchema.properties.header.items[1].enum[0] = '2024';
    ZodObjectGeneratorUtil.generate(definition, zodDir);
    const { OrdersTable, OrdersRowUtil, OrdersTableUtil } = await import(path.join(zodDir, 'index.ts'));
    const table = OrdersTable.parse({
      ...ORDERS_JSON.sheets[0].blocks[0],
      header: ['order_id', '2024', 'is_paid'],
    });
    const row = OrdersTableUtil.getRow(table, 0);

    expect(OrdersRowUtil.getOrderId(row)).toBe('ORD-1');
    expect(OrdersRowUtil.get2024(row)).toBe(250.5);
    expect(OrdersRowUtil.getIsPaid(row)).toBe(true);
  });

  it('creates a fresh workbook with its schema sheets, blocks, and table headers', async () => {
    const {
      OrdersWorkbook,
      OrdersWorkbookUtil,
      OrdersSheetUtil,
      OrdersTableUtil,
      SummaryListUtil,
    } = await generateOrders();
    const first = OrdersWorkbookUtil.create();
    const second = OrdersWorkbookUtil.create();
    const sheet = OrdersWorkbookUtil.getOrdersSheet(first);
    const table = OrdersSheetUtil.getOrdersTable(sheet);
    const list = OrdersSheetUtil.getSummaryList(sheet);

    expect(OrdersWorkbook.parse(first)).toEqual(first);
    expect(table.header).toEqual(['order_id', 'amount', 'is_paid']);
    expect(table.rows).toEqual([]);
    expect(list.items).toEqual([]);
    expect(OrdersSheetUtil.create()).toEqual(sheet);
    expect(OrdersTableUtil.create()).toEqual(table);
    expect(SummaryListUtil.create()).toEqual(list);

    table.header.push('local_note');
    expect(OrdersSheetUtil.getOrdersTable(second.sheets[0]).header).toEqual([
      'order_id',
      'amount',
      'is_paid',
    ]);
  });

  it('generates beans that accept the workbook JSON they came from', async () => {
    const { OrdersWorkbook } = await generateOrders();

    expect(OrdersWorkbook.parse(ORDERS_JSON)).toEqual(ORDERS_JSON);
  });

  it('keeps extra blocks and reads unset cells as null', async () => {
    const { OrdersWorkbook, OrdersSheetUtil, OrdersRowUtil } = await generateOrders();
    const workbook = structuredClone(ORDERS_JSON);
    const sheet = workbook.sheets[0];
    const table = sheet.blocks[0];
    table.rows = [['ORD-1', null]];
    const extraList = { name: 'extra_list', '@entity': 'list', items: [{ note: 'kept' }] };

    const parsed = OrdersWorkbook.parse({
      ...workbook,
      id: null,
      sheets: [{ ...sheet, metadata: null, blocks: [...sheet.blocks, extraList] }],
    });

    expect(parsed.id).toBeNull();
    expect(parsed.sheets[0].metadata).toBeNull();
    expect(parsed.sheets[0].blocks[2]).toEqual(extraList);
    const [row] = OrdersSheetUtil.getOrdersTable(parsed.sheets[0]).rows;
    expect(OrdersRowUtil.getAmount(row)).toBeNull();
    expect(OrdersRowUtil.getIsPaid(row)).toBeNull();
  });

  it('keeps extra sheets and finds known sheets and blocks without regard to case', async () => {
    const { OrdersWorkbook, OrdersWorkbookUtil, OrdersSheetUtil, OrdersRowUtil, OrdersTable } =
      await generateOrders();
    const json = structuredClone(ORDERS_JSON);
    json.name = 'OrdersWorkbook';
    json.sheets[0].name = 'ORDERS_SHEET';
    json.sheets[0].blocks[0].name = 'ORDERS_TABLE';
    json.sheets[0].blocks[1].name = 'SUMMARY_LIST';
    const extraSheet = { name: 'extra_sheet', '@entity': 'sheet', blocks: [] };
    json.sheets.push(extraSheet);

    const workbook = OrdersWorkbook.parse(json);
    const sheet = OrdersWorkbookUtil.getOrdersSheet(workbook);
    const table = OrdersSheetUtil.getOrdersTable(sheet);

    expect(workbook).toEqual(json);
    expect(sheet.name).toBe('ORDERS_SHEET');
    expect(OrdersRowUtil.getAmount(table.rows[0])).toBe(250.5);
    expect(OrdersSheetUtil.getSummaryList(sheet).name).toBe('SUMMARY_LIST');
    expect(OrdersTable.safeParse({ ...table, name: 'other_table' }).success).toBe(false);
    expect(
      OrdersWorkbook.safeParse({
        ...json,
        sheets: [{ ...sheet, blocks: [{ ...table, header: [] }] }],
      }).success,
    ).toBe(false);
  });

  it('keeps new columns appended by the backend', async () => {
    const { OrdersWorkbook, OrdersSheetUtil, OrdersRowUtil, OrdersTableUtil } = await generateOrders();
    const json = structuredClone(ORDERS_JSON);
    const sourceTable = json.sheets[0].blocks[0];
    sourceTable.header.push('note');
    sourceTable.rows[0].push('new column');

    const workbook = OrdersWorkbook.parse(json);
    const table = OrdersSheetUtil.getOrdersTable(workbook.sheets[0]);
    const row = OrdersTableUtil.getRow(table, 0);

    expect(OrdersRowUtil.getAmount(row)).toBe(250.5);
    expect(row[3]).toBe('new column');
    expect(table.header).toEqual(['order_id', 'amount', 'is_paid', 'note']);
  });

  it('rejects a header with a missing known column', async () => {
    const { OrdersWorkbook } = await generateOrders();
    const json = structuredClone(ORDERS_JSON);
    json.sheets[0].blocks[0].header.pop();

    const result = OrdersWorkbook.safeParse(json);

    expect(result.success).toBe(false);
    expect(result.error.issues[0].path).toEqual(['sheets', 0, 'blocks', 0, 'header']);
  });

  it('rejects a reordered header before any row can be read', async () => {
    const { OrdersWorkbook } = await generateOrders();
    const workbook = structuredClone(ORDERS_JSON);
    const table = workbook.sheets[0].blocks[0];
    table.header = ['is_paid', 'amount', 'order_id'];
    table.rows = [];

    const result = OrdersWorkbook.safeParse(workbook);

    expect(result.success).toBe(false);
    expect(result.error.issues[0].path).toEqual(['sheets', 0, 'blocks', 0, 'header']);
  });

  it('generates beans that reject a cell of the wrong type and name its path', async () => {
    const { OrdersWorkbook } = await generateOrders();
    const json = structuredClone(ORDERS_JSON);
    (json.sheets[0].blocks[0].rows as unknown[][])[0][1] = 'free';

    const result = OrdersWorkbook.safeParse(json);

    expect(result.success).toBe(false);
    expect(result.error.issues[0].path).toEqual(['sheets', 0, 'blocks', 0, 'rows', 0, 1]);
  });

  it('generates a get and a set accessor for each row column and list item', async () => {
    const { OrdersRowUtil, SummaryListUtil, OrdersWorkbook } = await generateOrders();
    const list = OrdersWorkbook.parse(ORDERS_JSON).sheets[0].blocks[1];

    expect(OrdersRowUtil.getAmount(OrdersRowUtil.setAmount(['ORD-1', 250.5, true], 9))).toBe(9);
    expect(SummaryListUtil.getTotalOrders(list)).toBe(1);
    expect(SummaryListUtil.getTotalOrders(SummaryListUtil.setTotalOrders(list, 7))).toBe(7);
    expect(SummaryListUtil.setTotalOrders(list, 7).items).toHaveLength(list.items.length);
  });

  it('generates a util per bean with the typed methods of the generated classes', async () => {
    const {
      OrdersWorkbook,
      OrdersWorkbookUtil,
      OrdersSheetUtil,
      OrdersTableUtil,
      OrdersRowUtil,
      SummaryListUtil,
    } = await generateOrders();
    const workbook = OrdersWorkbook.parse(ORDERS_JSON);

    const sheet = OrdersWorkbookUtil.getOrdersSheet(workbook);
    const table = OrdersSheetUtil.getOrdersTable(sheet);
    const list = OrdersSheetUtil.getSummaryList(sheet);

    expect(OrdersTableUtil.getRow(table, 0)).toEqual(['ORD-1', 250.5, true]);
    expect(SummaryListUtil.getGeneratedBy(list)).toBe('system');
    const row = OrdersRowUtil.create({ order_id: 'ORD-2', amount: 10, is_paid: false });
    expect(OrdersTableUtil.getRow(OrdersTableUtil.addRow(table, row), 1)).toEqual([
      'ORD-2',
      10,
      false,
    ]);
    expect(
      SummaryListUtil.getTotalOrders(SummaryListUtil.setTotalOrders({ ...list, items: [] }, 5)),
    ).toBe(5);
    expect(OrdersWorkbookUtil.addOrdersSheet(workbook, sheet).sheets).toHaveLength(2);
    expect(workbook).toEqual(ORDERS_JSON);
  });

  it('compiles a consumer that uses the row type for its own table', () => {
    const definition = schema('orders_workbook');
    const blocks = definition.properties.sheets.items.oneOf[0].properties.blocks.items.oneOf;
    blocks[0].properties.header.items[0].enum[0] = '@entity';
    const members = structuredClone(blocks[0]);
    members.properties.name.enum[0] = 'member_table';
    blocks.push(members);
    ZodObjectGeneratorUtil.generate(definition, zodDir);

    fs.writeFileSync(
      path.join(zodDir, 'consumer.ts'),
      `
import { MemberRowUtil, OrdersRow, OrdersRowUtil, OrdersTable, OrdersTableUtil } from './index';

const table = OrdersTable.parse({
  '@entity': 'table',
  name: 'orders_table',
  header: ['@entity', 'amount', 'is_paid'],
  rows: [['ORD-1', 50, true]],
});
const row: OrdersRow = OrdersTableUtil.getRow(table, 0);
const amount: number | null = OrdersRowUtil.getAmount(row);
OrdersTableUtil.addRow(table, OrdersRowUtil.create({ '@entity': OrdersRowUtil.getEntity(row), amount }));

const member = MemberRowUtil.create({ amount: 10 });
// @ts-expect-error an orders accessor requires an orders row
OrdersRowUtil.getAmount(member);
// @ts-expect-error an orders table requires an orders row
OrdersTableUtil.addRow(table, member);
`,
    );

    // Type-check against the packages installed here.
    fs.writeFileSync(
      path.join(zodDir, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          module: 'ESNext',
          moduleResolution: 'bundler',
          noEmit: true,
          skipLibCheck: true,
          strict: true,
          target: 'ES2022',
        },
        include: ['consumer.ts'],
      }),
    );

    const tsc = path.join(PACKAGE_DIR, 'node_modules', 'typescript-native', 'bin', 'tsc');
    execFileSync(process.execPath, [tsc, '-p', zodDir], { stdio: 'inherit' });
  });

  it('limits string enums and allows null for nullable fields', async () => {
    ZodObjectGeneratorUtil.generate(schema('status_workbook'), zodDir);
    const { OrdersRow } = await import(path.join(zodDir, 'index.ts'));

    expect(OrdersRow.safeParse(['paid', null]).success).toBe(true);
    expect(OrdersRow.safeParse(['refunded', 10]).success).toBe(false);
  });
});
