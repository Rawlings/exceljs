import { Readable } from 'node:stream';
import ExcelJS from '../../../../src/index';
import type { CsvReadOptions, CsvWriteOptions } from '../../../../src/formats/csv/csv';
import type Worksheet from '../../../../src/core/worksheet';
import { formatDate, parseDateStrict } from '../../../../src/formats/csv/date-format';

// Expected values below were recorded from the original exceljs 4.4.0 implementation
// (fast-csv + dayjs).

async function readCsv(text: string, options?: Partial<CsvReadOptions>) {
  const wb = new ExcelJS.Workbook();
  const ws = await wb.csv.read(Readable.from([Buffer.from(text)]), options);
  const rows: unknown[][] = [];
  ws.eachRow({ includeEmpty: true }, (row) => {
    rows.push((row.values as unknown[]).slice(1));
  });
  return rows;
}

async function writeCsv(fill: (ws: Worksheet) => void, options?: Partial<CsvWriteOptions>) {
  const wb = new ExcelJS.Workbook();
  fill(wb.addWorksheet('S1'));
  return (await wb.csv.writeBuffer(options)).toString('utf8');
}

describe('csv', () => {
  describe('reading', () => {
    it('parses dates in local time with the default date formats', async () => {
      const rows = await readCsv('2019-11-04,11-04-2019,2019-11-04T10:17:55\n');
      expect(rows[0]).to.deep.equal([
        new Date(2019, 10, 4, 0, 0, 0),
        new Date(2019, 10, 4, 0, 0, 0),
        new Date(2019, 10, 4, 10, 17, 55),
      ]);
    });

    it('honours the offset of ISO strings only when it matches the local zone (strict mode)', async () => {
      const rows = await readCsv('2019-11-04T10:17:55Z,1234-5thisisnotadate,00210PRG1\n');
      const date = rows[0]?.[0];
      const expected = parseDateStrict('2019-11-04T10:17:55Z', 'YYYY-MM-DD[T]HH:mm:ssZ');
      expect(date).to.deep.equal(expected ?? '2019-11-04T10:17:55Z');
      expect(rows[0]?.slice(1)).to.deep.equal(['1234-5thisisnotadate', '00210PRG1']);
    });

    it('maps numbers, booleans, errors and empty values', async () => {
      const rows = await readCsv('1,-2.5,true,false,#N/A,,Infinity,text\n');
      expect(rows[0]).to.deep.equal([
        1,
        -2.5,
        true,
        false,
        { error: '#N/A' },
        undefined,
        'Infinity',
        'text',
      ]);
    });

    it('supports custom dateFormats', async () => {
      const rows = await readCsv('31/12/2020 10:30:00\n', { dateFormats: ['DD/MM/YYYY HH:mm:ss'] });
      expect(rows[0]).to.deep.equal([new Date(2020, 11, 31, 10, 30, 0)]);
    });

    it('supports quoted fields, escaped quotes, multi-line fields and CRLF', async () => {
      const rows = await readCsv('"x ""q"" y",2,\r\n,,\n\n"multi\nline",3.5\r\n');
      expect(rows).to.deep.equal([['x "q" y', 2], [], [], ['multi\nline', 3.5]]);
    });

    it('supports parser options', async () => {
      expect(await readCsv('a;b\n1;2\n', { parserOptions: { delimiter: ';' } })).to.deep.equal([
        ['a', 'b'],
        [1, 2],
      ]);
      expect(
        await readCsv('# note\na,b\n# more\nc,d\n', { parserOptions: { comment: '#' } }),
      ).to.deep.equal([
        ['a', 'b'],
        ['c', 'd'],
      ]);
      expect(await readCsv('a\n\nb\n', { parserOptions: { ignoreEmpty: true } })).to.deep.equal([
        ['a'],
        ['b'],
      ]);
      expect(
        await readCsv('l1\nl2\nl3\nl4\n', {
          parserOptions: { skipLines: 1, skipRows: 1, maxRows: 1 },
        }),
      ).to.deep.equal([['l3']]);
      expect(await readCsv(' a , b \n', { parserOptions: { trim: true } })).to.deep.equal([
        ['a', 'b'],
      ]);
    });

    it('rejects on malformed quoting with the fast-csv messages', async () => {
      await expect(readCsv('a,b\n"unterminated,2\n')).rejects.toThrow(
        "Parse Error: missing closing: '\"' in line: at '\"unterminated,2\\n'",
      );
      await expect(readCsv('a,"b"x,c\n')).rejects.toThrow(
        "Parse Error: expected: ',' OR new line got: 'x'. at 'x,c\\n'",
      );
    });

    it('produces the same result for any chunking of the input', async () => {
      const text = '"a,1",2\r\n"b\nc",3\r\nlast,4';
      const wb = new ExcelJS.Workbook();
      const chunks = Array.from({ length: Math.ceil(text.length / 2) }, (_, i) =>
        Buffer.from(text.slice(i * 2, i * 2 + 2)),
      );
      const ws = await wb.csv.read(Readable.from(chunks));
      expect(ws.getRow(1).values).to.deep.equal([undefined, 'a,1', 2]);
      expect(ws.getRow(2).values).to.deep.equal([undefined, 'b\nc', 3]);
      expect(ws.getRow(3).values).to.deep.equal([undefined, 'last', 4]);
    });
  });

  describe('writing', () => {
    it('writes without a trailing row delimiter and quotes special characters', async () => {
      const csv = await writeCsv((ws) => {
        ws.addRow([1, 'two', 'with,comma', 'quo"te', 'new\nline', 'pipe|x', '', null, true, 0]);
        ws.addRow(['x']);
      });
      expect(csv).to.equal('1,two,"with,comma","quo""te","new\nline","pipe|x",,,true,0\nx');
    });

    it('writes hyperlinks, formulas, errors and rich text values', async () => {
      const csv = await writeCsv((ws) => {
        ws.addRow([
          { text: 'link', hyperlink: 'http://a.b' },
          { formula: 'A1', result: 5 },
          { formula: 'A1' },
          { error: '#N/A' },
          { richText: [{ text: 'rt' }] },
        ]);
      });
      expect(csv).to.equal('http://a.b,5,,#N/A,"{""richText"":[{""text"":""rt""}]}"');
    });

    it('formats dates with dayjs compatible patterns', async () => {
      const date = new Date(Date.UTC(2020, 1, 29, 13, 5, 9, 7));
      const fill = (ws: Worksheet) => {
        ws.addRow([date]);
      };
      expect(await writeCsv(fill, { dateUTC: true })).to.equal('2020-02-29T13:05:09Z');
      expect(
        await writeCsv(fill, { dateFormat: 'YYYY-MM-DD HH:mm:ss.SSS', dateUTC: true }),
      ).to.equal('2020-02-29 13:05:09.007');
      expect(
        await writeCsv(fill, { dateFormat: 'dddd, MMMM D YYYY h:mm A [UTC]', dateUTC: true }),
      ).to.equal('"Saturday, February 29 2020 1:05 PM UTC"');
      expect(await writeCsv(fill)).to.equal(formatDate(date));
    });

    it('selects the worksheet by name or id and keeps empty rows', async () => {
      const wb = new ExcelJS.Workbook();
      wb.addWorksheet('first').addRow(['a']);
      const second = wb.addWorksheet('second');
      second.getCell('A1').value = 'x';
      second.getCell('A4').value = 'y';
      expect((await wb.csv.writeBuffer({ sheetName: 'second' })).toString()).to.equal('x\n\n\ny');
      expect((await wb.csv.writeBuffer({ sheetId: 2 })).toString()).to.equal('x\n\n\ny');
      expect(
        (await wb.csv.writeBuffer({ sheetName: 'second', includeEmptyRows: false })).toString(),
      ).to.equal('x\ny');
    });

    it('supports fast-csv formatter options', async () => {
      const fill = (ws: Worksheet) => {
        ws.addRow(['a', 'b c']);
        ws.addRow([1, 2]);
      };
      expect(await writeCsv(fill, { formatterOptions: { delimiter: ';' } })).to.equal('a;b c\n1;2');
      expect(await writeCsv(fill, { formatterOptions: { quoteColumns: true } })).to.equal(
        '"a","b c"\n"1","2"',
      );
      expect(await writeCsv(fill, { formatterOptions: { rowDelimiter: '\r\n' } })).to.equal(
        'a,b c\r\n1,2',
      );
      expect(await writeCsv(fill, { formatterOptions: { includeEndRowDelimiter: true } })).to.equal(
        'a,b c\n1,2\n',
      );
      expect(await writeCsv(fill, { formatterOptions: { writeBOM: true } })).to.equal(
        '\ufeffa,b c\n1,2',
      );
      expect(await writeCsv(fill, { formatterOptions: { headers: ['h1', 'h2'] } })).to.equal(
        'h1,h2\na,b c\n1,2',
      );
    });
  });
});
