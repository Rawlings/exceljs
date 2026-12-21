import { describe, it, expect, vi } from 'vitest';
import ExcelJS from '../../../src/index';
import { Anchor } from '../../../src/core/anchor';

// Regression tests pinning behaviour of the original (JavaScript) exceljs v4.4.0 for the core
// document classes. Expected values were captured from the original implementation.

const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

// the typings are stricter than what the original accepted at runtime
type Loose = Record<string, unknown>;
const loose = (v: unknown) => v as Loose;

describe('original parity: Workbook', () => {
  it('has no defaults other than the original ones', () => {
    const wb = new ExcelJS.Workbook();
    expect(Object.keys(wb)).toEqual([
      'category',
      'company',
      'created',
      'description',
      'keywords',
      'manager',
      'modified',
      'properties',
      'calcProperties',
      '_worksheets',
      'subject',
      'title',
      'views',
      'media',
      'pivotTables',
      '_definedNames',
    ]);
    expect(wb.properties).toEqual({});
    expect(wb.calcProperties).toEqual({});
    const { model } = wb;
    expect(model.lastPrinted).toBeUndefined();
    expect(model.language).toBeUndefined();
    expect(model.revision).toBeUndefined();
    expect(model.contentStatus).toBeUndefined();
    expect(model.creator).toBe('Unknown');
    expect(model.lastModifiedBy).toBe('Unknown');
  });

  it('removeWorksheet keeps the other worksheet ids stable', () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet('a');
    wb.addWorksheet('b');
    wb.addWorksheet('c');
    wb.removeWorksheet('b');
    expect(wb.worksheets.map((w) => [w.id, w.name])).toEqual([
      [1, 'a'],
      [3, 'c'],
    ]);
    expect(wb.getWorksheet(3)?.name).toBe('c');
    expect(wb.getWorksheet(2)).toBeUndefined();
    expect(wb.nextId).toBe(2);
  });

  it('getWorksheet only looks up numbers by id and strings by name', () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet('a');
    wb.addWorksheet('2');
    expect(wb.getWorksheet('1')).toBeUndefined();
    expect(wb.getWorksheet('2')?.id).toBe(2);
    expect(wb.getWorksheet(0)).toBeUndefined();
  });

  it('rejects an empty worksheet name but defaults an undefined one', () => {
    const wb = new ExcelJS.Workbook();
    expect(() => wb.addWorksheet('')).toThrow("The name can't be empty.");
    expect(wb.addWorksheet().name).toBe('sheet1');
    expect(wb.addWorksheet(undefined).name).toBe('sheet2');
  });
});

describe('original parity: Worksheet', () => {
  it('constructor defaults', () => {
    const ws = new ExcelJS.Workbook().addWorksheet('s');
    expect(ws.properties).toEqual({
      defaultRowHeight: 15,
      dyDescent: 55,
      outlineLevelCol: 0,
      outlineLevelRow: 0,
    });
    expect(loose(ws.pageSetup).rowBreaks).toBeNull();
    expect(loose(ws.pageSetup).colBreaks).toBeNull();
    expect(ws.pageSetup.fitToPage).toBe(false);
    expect(ws.headerFooter).toEqual({
      differentFirst: false,
      differentOddEven: false,
      oddHeader: null,
      oddFooter: null,
      evenHeader: null,
      evenFooter: null,
      firstHeader: null,
      firstFooter: null,
    });
    expect(ws.autoFilter).toBeNull();
    expect(ws.sheetProtection).toBeNull();
    expect(Object.keys(ws)).toEqual([
      '_workbook',
      'id',
      'orderNo',
      '_name',
      'state',
      '_rows',
      '_columns',
      '_keys',
      '_merges',
      'rowBreaks',
      'properties',
      'pageSetup',
      'headerFooter',
      'dataValidations',
      'views',
      'autoFilter',
      '_media',
      'sheetProtection',
      'tables',
      'pivotTables',
      'conditionalFormattings',
    ]);
  });

  it('fitToPage is derived with || semantics', () => {
    const wb = new ExcelJS.Workbook();
    expect(
      wb.addWorksheet('a', { pageSetup: { fitToWidth: 0, fitToHeight: 2 } }).pageSetup.fitToPage,
    ).toBe(true);
    expect(wb.addWorksheet('b', { pageSetup: { fitToWidth: 0 } }).pageSetup.fitToPage).toBe(false);
    expect(
      wb.addWorksheet('c', { pageSetup: { fitToWidth: 2, scale: 50 } }).pageSetup.fitToPage,
    ).toBe(false);
  });

  it('model reports null for autoFilter and keeps the original key order', () => {
    const ws = new ExcelJS.Workbook().addWorksheet('s');
    const { model } = ws;
    expect(model.autoFilter).toBeNull();
    expect(Object.keys(model)).toEqual([
      'id',
      'name',
      'dataValidations',
      'properties',
      'state',
      'pageSetup',
      'headerFooter',
      'rowBreaks',
      'views',
      'autoFilter',
      'media',
      'sheetProtection',
      'tables',
      'pivotTables',
      'conditionalFormattings',
      'cols',
      'rows',
      'dimensions',
      'merges',
    ]);
  });

  it('keeps worksheet.properties as written after an xlsx round trip', async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet('s').addRow([1]);
    const buffer = await wb.xlsx.writeBuffer();
    const wb2 = new ExcelJS.Workbook();
    await wb2.xlsx.load(Buffer.from(buffer));
    const ws2 = wb2.getWorksheet('s');
    expect(ws2?.properties).toEqual({
      defaultRowHeight: 15,
      outlineLevelCol: 0,
      outlineLevelRow: 0,
      dyDescent: 55,
    });
    expect(ws2?.headerFooter).toBeNull();
    expect(ws2?.pivotTables).toBeUndefined();
    expect(ws2?.model.pivotTables).toBeUndefined();
    // a fresh worksheet starts with an empty list
    expect(new ExcelJS.Workbook().addWorksheet('n').model.pivotTables).toEqual([]);
  });

  it('tabColor setter stores the value as given', () => {
    const ws = new ExcelJS.Workbook().addWorksheet('s');
    vi.spyOn(console, 'trace').mockImplementation(() => {});
    ws.tabColor = { argb: 'FF00FF00' };
    expect(ws.properties.tabColor).toEqual({ argb: 'FF00FF00' });
    vi.restoreAllMocks();
  });

  it('the header row count honours a headers array on column definitions', () => {
    const ws = new ExcelJS.Workbook().addWorksheet('s');
    loose(ws).columns = [
      { header: 'a', key: 'a' },
      { headers: ['x', 'y'], key: 'c' },
    ];
    expect(loose(ws)['_headerRowCount']).toBe(2);
  });

  it('lastRow / rowCount cope with trailing rows removed by spliceRows', () => {
    const ws = new ExcelJS.Workbook().addWorksheet('s');
    ws.addRows([[1], [2], [3]]);
    ws.spliceRows(3, 1);
    expect(ws.rowCount).toBe(2);
    expect(loose(ws)['_rows']).toHaveLength(3);
    expect(ws.lastRow).toBeUndefined();
    expect(ws.addRow([9]).number).toBe(3);
  });

  it('spliceColumns replaces falsy insert values with null', () => {
    const ws = new ExcelJS.Workbook().addWorksheet('s');
    ws.addRows([['a'], ['b'], ['c'], ['d']]);
    ws.spliceColumns(1, 0, [0, '', false, 'z']);
    expect([1, 2, 3, 4].map((r) => ws.getCell(r, 1).value)).toEqual([null, null, null, 'z']);
  });

  it('protect only accepts finite numbers as spinCount', async () => {
    const ws = new ExcelJS.Workbook().addWorksheet('s');
    await ws.protect(undefined as unknown as string, loose({ spinCount: '5' }));
    expect(ws.sheetProtection).toEqual({ sheet: true });
    await ws.protect('pw', loose({ spinCount: -4.4 }));
    expect(ws.sheetProtection?.spinCount).toBe(0);
    await ws.protect('pw', loose({ spinCount: '5' }));
    expect(ws.sheetProtection?.spinCount).toBe(100000);
  });

  it('fillFormula picks the result layout from the first element', () => {
    const ws = new ExcelJS.Workbook().addWorksheet('s');
    ws.fillFormula('A1:B2', 'X', [
      [1, 2],
      [3, 4],
    ]);
    expect([
      ws.getCell('A1').result,
      ws.getCell('B1').result,
      ws.getCell('A2').result,
      ws.getCell('B2').result,
    ]).toEqual([1, 2, 3, 4]);
  });

  it('background and image models keep the original shape', () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('s');
    const id = wb.addImage({ base64: PNG, extension: 'png' });
    ws.addImage(id, { tl: 'C3', ext: { width: 5, height: 5 } } as unknown as string);
    ws.addBackgroundImage(id);
    const [image, background] = ws.model.media as unknown as Loose[];
    expect(Object.keys(image)).toEqual(['type', 'imageId', 'hyperlinks', 'range']);
    expect(image.range).toEqual({
      tl: { nativeCol: 3, nativeColOff: 0, nativeRow: 3, nativeRowOff: 0 },
      br: undefined,
      ext: { width: 5, height: 5 },
      editAs: undefined,
    });
    expect(background).toEqual({ type: 'background', imageId: id });
  });
});

describe('original parity: Table', () => {
  const makeTable = (extra: Loose = {}) =>
    loose({
      name: 'T',
      ref: 'A1',
      columns: [{ name: 'a' }, { name: 'b' }],
      rows: [[1, 2]],
      ...extra,
    });

  it('only defaults strictly undefined values', () => {
    const ws = new ExcelJS.Workbook().addWorksheet('s');
    const table = ws.addTable(
      makeTable({ headerRow: null, style: { theme: null, showRowStripes: null } }) as never,
    );
    const model = table.model as unknown as Loose;
    expect(model.headerRow).toBeNull();
    expect(model.style).toEqual({
      theme: null,
      showFirstColumn: false,
      showLastColumn: false,
      showRowStripes: null,
      showColumnStripes: false,
    });
  });

  it('defaults column totals fields like the original', () => {
    const ws = new ExcelJS.Workbook().addWorksheet('s');
    const table = ws.addTable(makeTable() as never);
    const columns = (table.model as unknown as { columns: Loose[] }).columns;
    expect(columns[0].totalsRowLabel).toBe('Total');
    expect(columns[1].totalsRowFunction).toBe('none');
    expect(columns[1].totalsRowFormula).toBeNull();
    expect(table.displayName).toBe('T');
  });

  it('validates with the original messages', () => {
    const ws = new ExcelJS.Workbook().addWorksheet('s');
    expect(() => ws.addTable(makeTable({ ref: undefined }) as never)).toThrow(
      'Table must have ref',
    );
    expect(() => ws.addTable(makeTable({ rows: undefined }) as never)).toThrow(
      'Table must have row definitions',
    );
    expect(() => ws.addTable(makeTable({ columns: undefined }) as never)).toThrow(
      'Table must have column definitions',
    );
    expect(() =>
      ws.addTable(
        makeTable({ columns: [{ name: 'a' }, { name: 'b', totalsRowFunction: 'bogus' }] }) as never,
      ),
    ).toThrow('Invalid Totals Row Function: bogus');
  });

  it('does not re-validate tables read from a file', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('s');
    ws.addTable(makeTable() as never);
    const buffer = await wb.xlsx.writeBuffer();
    const wb2 = new ExcelJS.Workbook();
    await wb2.xlsx.load(Buffer.from(buffer));
    const model = wb2.getWorksheet('s')?.getTable('T')?.model as unknown as Loose;
    expect('tl' in model).toBe(false);
    expect('rows' in model).toBe(false);
  });
});

describe('original parity: Anchor', () => {
  it('treats a null nativeCol as 0 like the original', () => {
    const anchor = new Anchor(undefined, loose({ nativeCol: null, nativeColOff: 5, col: 9 }));
    expect(anchor.model).toEqual({ nativeCol: 0, nativeColOff: 5, nativeRow: 0, nativeRowOff: 0 });
  });
});
