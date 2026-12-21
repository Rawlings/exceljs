import { Readable } from 'node:stream';

import ExcelJS from '../../../src/index';
import { unzip } from '../../../src/utils/stream/zip';

// Expected values below were recorded from the original exceljs 4.4.0 implementation.

async function workbookBuffer() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Data');
  ws.getCell('A1').value = 7;
  ws.getCell('B1').value = 'text';
  ws.getCell('C1').value = { formula: 'A1', result: 7 };
  ws.getCell('D1').value = { formula: 'A2' };
  ws.getCell('E1').value = { error: '#N/A' };
  ws.getCell('F1').value = true;
  ws.getCell('A2').value = { sharedFormula: 'C1', result: 8 } as never;
  ws.getRow(2).height = 30;
  ws.getColumn(1).width = 12;
  return Buffer.from(await wb.xlsx.writeBuffer());
}

async function readRows(
  options?: ConstructorParameters<typeof ExcelJS.stream.xlsx.WorkbookReader>[1],
) {
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(
    Readable.from([await workbookBuffer()]),
    options,
  );
  const rows: { sheet: string; number: number; values: unknown[] }[] = [];
  for await (const worksheet of reader) {
    for await (const row of worksheet) {
      rows.push({
        sheet: worksheet.name,
        number: row.number,
        values: (row.values as unknown[]).slice(1),
      });
    }
  }
  return rows;
}

describe('WorkbookReader (streaming)', () => {
  it('defaults to caching shared strings and emitting worksheets', () => {
    const reader = new ExcelJS.stream.xlsx.WorkbookReader('does-not-matter.xlsx');
    expect(reader.options).to.deep.equal({
      worksheets: 'emit',
      sharedStrings: 'cache',
      hyperlinks: 'ignore',
      styles: 'ignore',
      entries: 'ignore',
    });
  });

  it('resolves shared strings and keeps formula models free of extra properties', async () => {
    const rows = await readRows();
    expect(rows[0]).to.deep.equal({
      sheet: 'Data',
      number: 1,
      values: [7, 'text', { formula: 'A1', result: 7 }, { formula: 'A2' }, { error: '#N/A' }, true],
    });
  });

  it('leaves shared strings unresolved when they are not cached', async () => {
    const rows = await readRows({ sharedStrings: 'ignore' });
    expect(rows[0]?.values[1]).to.deep.equal({ sharedString: 0 });
  });

  it('replaces the constructor options when read() is given options (as the original does)', async () => {
    const reader = new ExcelJS.stream.xlsx.WorkbookReader();
    const worksheets: string[] = [];
    reader.on('worksheet', (ws: { name: string }) => worksheets.push(ws.name));
    const done = new Promise<void>((resolve, reject) => {
      reader.on('end', () => resolve());
      reader.on('error', reject);
    });
    await reader.read(Readable.from([await workbookBuffer()]), { sharedStrings: 'ignore' });
    await done;
    // `worksheets` is no longer defaulted to 'emit' once options are replaced
    expect(worksheets).to.deep.equal([]);
  });

  it('reads rows lazily, so a consumer can stop after the first row', async () => {
    const reader = new ExcelJS.stream.xlsx.WorkbookReader(Readable.from([await workbookBuffer()]));
    for await (const worksheet of reader) {
      for await (const row of worksheet) {
        expect(row.number).to.equal(1);
        break;
      }
    }
  });

  it('exposes the zipped parts in archive order', async () => {
    const files = unzip(await workbookBuffer());
    expect(Object.keys(files).slice(0, 2)).to.deep.equal(['[Content_Types].xml', '_rels/']);
  });
});
