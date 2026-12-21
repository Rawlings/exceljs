import fs from 'node:fs';
import { access } from 'node:fs/promises';
import { once } from 'node:events';
import { StringDecoder } from 'node:string_decoder';
import type { Readable } from 'node:stream';
import { PassThrough } from 'node:stream';
import type Workbook from '../../core/workbook.js';
import type Worksheet from '../../core/worksheet.js';
import type Row from '../../core/row.js';
import type { CellValue } from '../../core/cell.js';
import { CsvFormatter } from './csv-formatter.js';
import { CsvParser } from './csv-parser.js';
import { formatDate, parseDateStrict } from './date-format.js';

export interface FastCsvParserOptionsArgs {
  objectMode: boolean;
  delimiter: string;
  quote: string | boolean | null;
  escape: string;
  headers:
    | boolean
    | ((headers: (string | undefined | null)[]) => (string | undefined | null)[])
    | (string | undefined | null)[];
  renameHeaders: boolean;
  ignoreEmpty: boolean;
  comment: string;
  strictColumnHandling: boolean;
  discardUnmappedColumns: boolean;
  trim: boolean;
  ltrim: boolean;
  rtrim: boolean;
  encoding: BufferEncoding;
  maxRows: number;
  skipLines: number;
  skipRows: number;
}

export interface QuoteColumnMap {
  [s: string]: boolean;
}
export type QuoteColumns = boolean | boolean[] | QuoteColumnMap;

export interface RowMap {
  // oxlint-disable-next-line typescript/no-explicit-any
  [key: string]: any;
}
// oxlint-disable-next-line typescript/no-explicit-any
export type RowHashArray = [string, any][];
export type RowArray = string[];
export type Rows = RowArray | RowMap | RowHashArray;
export type RowTransformCallback = (error?: Error | null, row?: Rows) => void;
export interface RowTransformFunction {
  (row: Rows, callback: RowTransformCallback): void;
  (row: Rows): Rows;
}
export type HeaderArray = (string | undefined | null)[];
export type HeaderTransformFunction = (headers: HeaderArray) => HeaderArray;

export interface FastCsvFormatterOptionsArgs {
  objectMode: boolean;
  delimiter: string;
  rowDelimiter: string;
  quote: string | boolean;
  escape: string;
  quoteColumns: QuoteColumns;
  quoteHeaders: QuoteColumns;
  headers: null | boolean | string[];
  includeEndRowDelimiter: boolean;
  writeBOM: boolean;
  // any: mirrors fast-csv's own RowTransformFunction typing (public API, see src/temp.d.ts)
  // oxlint-disable-next-line typescript/no-explicit-any
  transform: (row: any, callback?: any) => any;
  alwaysWriteHeaders: boolean;
}

export interface CsvReadOptions {
  dateFormats: string[];
  encoding: string;
  // any: mirrors the public API contract in src/temp.d.ts (arbitrary user-supplied map fn)
  // oxlint-disable-next-line typescript/no-explicit-any
  map(value: any, index: number): any;
  sheetName: string;
  parserOptions: Partial<FastCsvParserOptionsArgs>;
}

export interface CsvWriteOptions {
  dateFormat: string;
  dateUTC: boolean;
  sheetName: string;
  sheetId: number;
  encoding: string;
  // any: mirrors the public API contract in src/temp.d.ts (arbitrary user-supplied map fn)
  // oxlint-disable-next-line typescript/no-explicit-any
  map(value: any, index: number): any;
  includeEmptyRows: boolean;
  formatterOptions: Partial<FastCsvFormatterOptionsArgs>;
}

async function fileExists(filename: string): Promise<boolean> {
  try {
    await access(filename);
    return true;
  } catch {
    return false;
  }
}

const SpecialValues: Record<string, CellValue> = {
  true: true,
  false: false,
  '#N/A': { error: '#N/A' },
  '#REF!': { error: '#REF!' },
  '#NAME?': { error: '#NAME?' },
  '#DIV/0!': { error: '#DIV/0!' },
  '#NULL!': { error: '#NULL!' },
  '#VALUE!': { error: '#VALUE!' },
  '#NUM!': { error: '#NUM!' },
};

const DEFAULT_DATE_FORMATS = [
  'YYYY-MM-DD[T]HH:mm:ssZ',
  'YYYY-MM-DD[T]HH:mm:ss',
  'MM-DD-YYYY',
  'YYYY-MM-DD',
];

/** Properties the default write map looks at on (possibly non-object) cell values. */
interface MappableValue {
  text?: unknown;
  hyperlink?: unknown;
  formula?: unknown;
  result?: unknown;
  error?: unknown;
}

/** Format all rows in order; callback style row transforms are awaited one row at a time. */
function formatRows(
  formatter: CsvFormatter,
  rows: CellValue[][],
  start = 0,
  chunks: string[] = [],
): Promise<string[]> {
  for (let index = start; index < rows.length; index++) {
    const formatted = formatter.format(rows[index]);
    if (!Array.isArray(formatted)) {
      return formatted.then((result) => {
        chunks.push(...result);
        return formatRows(formatter, rows, index + 1, chunks);
      });
    }
    chunks.push(...formatted);
  }
  return Promise.resolve(chunks);
}

/** Write the chunks to the stream, waiting for `drain` whenever its buffer is full. */
function writeChunks(stream: NodeJS.WritableStream, chunks: string[], start = 0): Promise<void> {
  for (let index = start; index < chunks.length; index++) {
    if (!stream.write(Buffer.from(chunks[index] as string, 'utf8'))) {
      return once(stream, 'drain').then(() => writeChunks(stream, chunks, index + 1));
    }
  }
  return Promise.resolve();
}

export type Csv = CSV;

export class CSV {
  workbook: Workbook;
  worksheet: Worksheet | null;

  constructor(workbook: Workbook) {
    this.workbook = workbook;
    this.worksheet = null;
  }

  async readFile(filename: string, options: Partial<CsvReadOptions> = {}): Promise<Worksheet> {
    if (!(await fileExists(filename))) {
      throw new Error(`File not found: ${filename}`);
    }
    const stream = fs.createReadStream(filename);
    const worksheet = await this.read(stream, options);
    stream.close();
    return worksheet;
  }

  read(stream: Readable, options: Partial<CsvReadOptions> = {}): Promise<Worksheet> {
    return new Promise((resolve, reject) => {
      const worksheet = this.workbook.addWorksheet(options.sheetName);

      const dateFormats = options.dateFormats || DEFAULT_DATE_FORMATS;
      const map =
        options.map ||
        ((datum: string): CellValue => {
          if (datum === '') {
            return null;
          }
          const datumNumber = Number(datum);
          if (!Number.isNaN(datumNumber) && datumNumber !== Infinity) {
            return datumNumber;
          }
          for (const dateFormat of dateFormats) {
            const date = parseDateStrict(datum, dateFormat);
            if (date) {
              return date;
            }
          }
          const special = SpecialValues[datum];
          if (special !== undefined) {
            return special;
          }
          return datum;
        });

      const parser = new CsvParser(options.parserOptions);
      const decoder = new StringDecoder(options.parserOptions?.encoding ?? 'utf8');
      let failed = false;

      const addRows = (rows: string[][]) => {
        for (const data of rows) {
          worksheet.addRow(data.map(map));
        }
      };
      const guard = (work: () => void) => {
        if (failed) return;
        try {
          work();
        } catch (error) {
          failed = true;
          reject(error);
        }
      };

      stream.on('data', (chunk: Buffer | string) => {
        guard(() => addRows(parser.write(decoder.write(chunk as Buffer))));
      });
      stream.on('end', () => {
        guard(() => {
          addRows(parser.end(decoder.end()));
          resolve(worksheet);
        });
      });
      stream.on('error', reject);
    });
  }

  createInputStream(): never {
    throw new Error(
      '`CSV#createInputStream` is deprecated. You should use `CSV#read` instead. This method will be removed in version 5.0. Please follow upgrade instruction: https://github.com/exceljs/exceljs/blob/master/UPGRADE-4.0.md',
    );
  }

  async write(
    stream: NodeJS.WritableStream,
    options: Partial<CsvWriteOptions> = {},
  ): Promise<void> {
    const worksheet = this.workbook.getWorksheet(options.sheetName || options.sheetId);

    const formatter = new CsvFormatter(options.formatterOptions);

    const { dateFormat, dateUTC } = options;
    const map =
      options.map ||
      ((value: CellValue): CellValue => {
        if (value) {
          const mappable = value as MappableValue;
          if (mappable.text || mappable.hyperlink) {
            return (mappable.hyperlink || mappable.text || '') as CellValue;
          }
          if (mappable.formula || mappable.result) {
            return (mappable.result || '') as CellValue;
          }
          if (value instanceof Date) {
            if (dateFormat) {
              return formatDate(value, dateFormat, dateUTC);
            }
            return formatDate(value, undefined, dateUTC);
          }
          if (mappable.error) {
            return mappable.error as CellValue;
          }
          if (typeof value === 'object') {
            return JSON.stringify(value);
          }
        }
        return value;
      });

    const includeEmptyRows = options.includeEmptyRows === undefined || options.includeEmptyRows;
    const rows: CellValue[][] = [];
    let lastRow = 1;
    if (worksheet) {
      worksheet.eachRow((row: Row, rowNumber: number) => {
        if (includeEmptyRows) {
          while (lastRow++ < rowNumber - 1) {
            rows.push([]);
          }
        }
        // Row's getter always returns CellValue[]; the wider RowValues type here
        // only reflects the setter's more permissive input type.
        const values = (row.values as CellValue[] | undefined) ?? [];
        values.shift();
        rows.push(values.map(map));
        lastRow = rowNumber;
      });
    }

    const chunks = await formatRows(formatter, rows);
    chunks.push(...formatter.finish());
    await writeChunks(stream, chunks);

    const finished = once(stream, 'finish');
    stream.end();
    await finished;
  }

  writeFile(filename: string, options: Partial<CsvWriteOptions> = {}): Promise<void> {
    const streamOptions = {
      encoding: (options.encoding || 'utf8') as BufferEncoding,
    };
    const stream = fs.createWriteStream(filename, streamOptions);

    return this.write(stream, options);
  }

  async writeBuffer(options: Partial<CsvWriteOptions> = {}): Promise<Buffer> {
    const chunks: Buffer[] = [];
    const stream = new PassThrough();
    stream.on('data', (chunk: Buffer) => chunks.push(chunk));
    await this.write(stream, options);
    return Buffer.concat(chunks);
  }
}

export default CSV;
