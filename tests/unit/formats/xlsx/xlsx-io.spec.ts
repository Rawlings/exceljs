import { PassThrough, Writable } from 'node:stream';

import ExcelJS from '../../../../src/index';
import XmlStream from '../../../../src/utils/stream/xml-stream';
import { unzip } from '../../../../src/utils/stream/zip';

// Expected values below were recorded from the original exceljs 4.4.0 implementation.

describe('xlsx io', () => {
  it('ends the destination stream after writing (the original piped the zip into it)', async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet('a').getCell('A1').value = 1;
    const chunks: Buffer[] = [];
    const finished = new Promise<void>((resolve) => {
      const sink = new Writable({
        write(chunk: Buffer, _encoding, callback) {
          chunks.push(chunk);
          callback();
        },
      });
      sink.on('finish', () => resolve());
      void wb.xlsx.write(sink);
    });
    await finished;
    expect(Object.keys(unzip(Buffer.concat(chunks)))).to.include('xl/workbook.xml');
  });

  it('writes explicit folder entries like the original (JSZip)', async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet('a').getCell('A1').value = 'x';
    const names = Object.keys(unzip(Buffer.from(await wb.xlsx.writeBuffer())));
    expect(names.slice(0, 6)).to.deep.equal([
      '[Content_Types].xml',
      '_rels/',
      '_rels/.rels',
      'xl/',
      'xl/_rels/',
      'xl/_rels/workbook.xml.rels',
    ]);
  });
});

describe('streaming workbook writer parity', () => {
  async function write(
    configure: (wb: InstanceType<typeof ExcelJS.stream.xlsx.WorkbookWriter>) => void,
    options = {},
  ) {
    const stream = new PassThrough();
    const chunks: Buffer[] = [];
    stream.on('data', (chunk: Buffer) => chunks.push(chunk));
    const wb = new ExcelJS.stream.xlsx.WorkbookWriter({ stream, ...options });
    configure(wb);
    await wb.commit();
    return unzip(Buffer.concat(chunks));
  }

  it('falls back to defaults for empty creator, lastModifiedBy and sheet name', async () => {
    const files = await write(
      (wb) => {
        wb.addWorksheet('').addRow(['x']).commit();
      },
      { creator: '', lastModifiedBy: '' },
    );
    expect(files['docProps/core.xml']?.toString()).to.contain('<dc:creator>ExcelJS</dc:creator>');
    expect(files['xl/workbook.xml']?.toString()).to.contain('<sheet sheetId="1" name="sheet1"');
  });

  it('writes sheet relationships with the same whitespace as the original', async () => {
    const files = await write((wb) => {
      const ws = wb.addWorksheet('a');
      ws.getCell('A1').value = { text: 'link', hyperlink: 'http://example.com/?a=1&b=2' };
      ws.commit();
    });
    expect(files['xl/worksheets/_rels/sheet1.xml.rels']?.toString()).to.equal(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
        '       <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="http://example.com/?a=1&amp;b=2" TargetMode="External"/>' +
        '</Relationships>',
    );
  });

  it('supports archiver style zip options', async () => {
    const files = await write(
      (wb) => {
        wb.addWorksheet('a').addRow(['x']).commit();
      },
      { zip: { store: true } },
    );
    expect(Object.keys(files)).to.include('xl/worksheets/sheet1.xml');
  });

  it('does not add folder entries to the streamed archive', async () => {
    const files = await write((wb) => {
      wb.addWorksheet('a').addRow(['x']).commit();
    });
    expect(Object.keys(files).filter((name) => name.endsWith('/'))).to.deep.equal([]);
  });
});

describe('XmlStream', () => {
  it('escapes quotes and apostrophes in text nodes like the original', () => {
    const xml = new XmlStream();
    xml.openNode('a');
    xml.writeText(`it's "quoted" & <tagged>`);
    xml.closeNode();
    expect(xml.xml).to.equal('<a>it&apos;s &quot;quoted&quot; &amp; &lt;tagged&gt;</a>');
  });
});
