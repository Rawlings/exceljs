/**
 * CSV row formatter that behaves like the one in `fast-csv`'s `@fast-csv/format`
 * (as used by the original ExcelJS) for the options exposed through
 * `CsvWriteOptions.formatterOptions`.
 */
import { isDeepStrictEqual } from 'node:util';

export type QuoteColumnConfig = boolean | boolean[] | Record<string, boolean>;

type Row = unknown;
export type TransformCallback = (error?: Error | null, row?: Row) => void;

export interface CsvFormatterOptions {
  delimiter?: string;
  rowDelimiter?: string;
  quote?: string | boolean;
  escape?: string;
  quoteColumns?: QuoteColumnConfig;
  quoteHeaders?: QuoteColumnConfig;
  headers?: null | boolean | string[];
  writeHeaders?: boolean;
  includeEndRowDelimiter?: boolean;
  writeBOM?: boolean;
  alwaysWriteHeaders?: boolean;
  /** User supplied row transform, either `(row) => row` or `(row, callback) => void` */
  transform?: (row: unknown, callback?: TransformCallback) => unknown;
}

const BOM = '\ufeff';

function escapeRegExp(value: string): string {
  return value.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
}

function isRowHashArray(row: Row): row is [string, unknown][] {
  if (Array.isArray(row)) {
    return Array.isArray(row[0]) && row[0].length === 2;
  }
  return false;
}

function isRowArray(row: Row): row is unknown[] {
  return Array.isArray(row) && !isRowHashArray(row);
}

function gatherHeaders(row: Row): string[] {
  if (isRowHashArray(row)) {
    // lets assume a multi-dimensional array with item 0 being the header
    return row.map((item) => item[0]);
  }
  if (Array.isArray(row)) {
    return row as string[];
  }
  return Object.keys(row as object);
}

export class CsvFormatter {
  private readonly delimiter: string;
  private readonly rowDelimiter: string;
  private readonly quote: string;
  private readonly escapedQuote: string;
  private readonly quoteColumns: QuoteColumnConfig;
  private readonly quoteHeaders: QuoteColumnConfig;
  private readonly includeEndRowDelimiter: boolean;
  private readonly alwaysWriteHeaders: boolean;
  private readonly shouldWriteHeaders: boolean;
  private readonly replaceRegExp: RegExp;
  private readonly escapeRegExp: RegExp;
  private readonly transform: CsvFormatterOptions['transform'];

  private headers: string[] | null;
  private hasWrittenHeaders = false;
  private hasWrittenBOM: boolean;
  private rowCount = 0;

  constructor(options: CsvFormatterOptions = {}) {
    this.delimiter = options.delimiter ?? ',';
    this.rowDelimiter = options.rowDelimiter ?? '\n';
    if (options.quote === false) {
      this.quote = '';
    } else if (typeof options.quote === 'string') {
      this.quote = options.quote;
    } else {
      this.quote = '"';
    }
    const escape = typeof options.escape === 'string' ? options.escape : this.quote;
    this.escapedQuote = `${escape}${this.quote}`;
    this.quoteColumns = options.quoteColumns ?? false;
    this.quoteHeaders =
      options.quoteHeaders === undefined ? this.quoteColumns : options.quoteHeaders;
    this.includeEndRowDelimiter = options.includeEndRowDelimiter ?? false;
    this.alwaysWriteHeaders = options.alwaysWriteHeaders ?? false;
    this.shouldWriteHeaders = !!options.headers && (options.writeHeaders ?? true);
    this.headers = Array.isArray(options.headers) ? options.headers : null;
    this.hasWrittenBOM = !options.writeBOM;

    if (options.transform !== undefined && typeof options.transform !== 'function') {
      throw new TypeError('The transform should be a function');
    }
    this.transform = options.transform;

    this.replaceRegExp = new RegExp(this.quote, 'g');
    this.escapeRegExp = new RegExp(`[${this.delimiter}${escapeRegExp(this.rowDelimiter)}|\r|\n]`);
  }

  /** Format a single row; resolves to the text chunks to write. */
  format(row: Row): string[] | Promise<string[]> {
    const chunks: string[] = [];
    if (!this.hasWrittenBOM) {
      chunks.push(BOM);
      this.hasWrittenBOM = true;
    }

    if (!this.transform) {
      this.formatTransformed(row, row, chunks);
      return chunks;
    }

    const { transform } = this;
    if (transform.length === 1) {
      this.formatTransformed(row, transform(row), chunks);
      return chunks;
    }
    return new Promise<string[]>((resolve, reject) => {
      const callback: TransformCallback = (error, transformed) => {
        if (error) {
          reject(error);
          return;
        }
        try {
          this.formatTransformed(row, transformed, chunks);
          resolve(chunks);
        } catch (formatError) {
          reject(formatError);
        }
      };
      transform(row, callback);
    });
  }

  /** Text to write once all rows have been formatted. */
  finish(): string[] {
    const chunks: string[] = [];
    if (this.alwaysWriteHeaders && this.rowCount === 0) {
      if (!this.headers) {
        throw new Error(
          '`alwaysWriteHeaders` option is set to true but `headers` option not provided.',
        );
      }
      chunks.push(this.formatColumns(this.headers, true));
    }
    if (this.includeEndRowDelimiter) {
      chunks.push(this.rowDelimiter);
    }
    return chunks;
  }

  // -------------------------------------------------------------------------

  private formatTransformed(row: Row, transformed: Row, chunks: string[]): void {
    if (!row) return;
    if (!transformed) return;

    const { shouldFormatColumns, headers } = this.checkHeaders(transformed);
    if (this.shouldWriteHeaders && headers && !this.hasWrittenHeaders) {
      chunks.push(this.formatColumns(headers, true));
      this.hasWrittenHeaders = true;
    }
    if (shouldFormatColumns) {
      chunks.push(this.formatColumns(this.gatherColumns(transformed), false));
    }
  }

  /** Check whether headers must be written; returns true for the row to also be written. */
  private checkHeaders(row: Row): { shouldFormatColumns: boolean; headers: string[] | null } {
    if (this.headers) {
      // either the headers were provided by the user or we have already gathered them
      return { shouldFormatColumns: true, headers: this.headers };
    }
    const headers = gatherHeaders(row);
    this.headers = headers;
    if (!this.shouldWriteHeaders) {
      // if we are not supposed to write the headers then always format the columns
      return { shouldFormatColumns: true, headers: null };
    }
    // if the row is equal to headers don't format
    return { shouldFormatColumns: !isDeepStrictEqual(headers, row), headers };
  }

  private gatherColumns(row: Row): unknown[] {
    const { headers } = this;
    if (headers === null) {
      throw new Error('Headers is currently null');
    }
    if (!Array.isArray(row)) {
      return headers.map((header) => (row as Record<string, unknown>)[header]);
    }
    if (isRowHashArray(row)) {
      return headers.map((_header, i) => {
        const col = row[i];
        return col ? col[1] : '';
      });
    }
    // if it's a one dimensional array and headers were not provided then just return the row
    if (isRowArray(row) && !this.shouldWriteHeaders) {
      return row;
    }
    return headers.map((_header, i) => row[i]);
  }

  private formatColumns(columns: unknown[], isHeadersRow: boolean): string {
    const formatted = columns
      .map((field, i) => this.formatField(field, i, isHeadersRow))
      .join(this.delimiter);
    const { rowCount } = this;
    this.rowCount += 1;
    return rowCount ? `${this.rowDelimiter}${formatted}` : formatted;
  }

  private shouldQuote(fieldIndex: number, isHeader: boolean): boolean {
    const quoteConfig = isHeader ? this.quoteHeaders : this.quoteColumns;
    if (typeof quoteConfig === 'boolean') return quoteConfig;
    if (Array.isArray(quoteConfig)) return quoteConfig[fieldIndex] ?? false;
    if (this.headers !== null) {
      return quoteConfig[this.headers[fieldIndex] as string] ?? false;
    }
    return false;
  }

  private formatField(field: unknown, fieldIndex: number, isHeader: boolean): string {
    const prepared = `${field === null || field === undefined ? '' : field}`.replace(/\0/g, '');
    if (this.quote !== '' && prepared.includes(this.quote)) {
      return this.quoteField(prepared.replace(this.replaceRegExp, this.escapedQuote));
    }
    if (prepared.search(this.escapeRegExp) !== -1 || this.shouldQuote(fieldIndex, isHeader)) {
      return this.quoteField(prepared);
    }
    return prepared;
  }

  private quoteField(field: string): string {
    return `${this.quote}${field}${this.quote}`;
  }
}
