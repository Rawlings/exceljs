/**
 * Incremental CSV tokenizer/parser that behaves like the one in `fast-csv`'s
 * `@fast-csv/parse` (as used by the original ExcelJS), for the options that
 * matter when reading rows as arrays.
 */

export interface CsvParserOptions {
  delimiter?: string;
  quote?: string | boolean | null;
  escape?: string | null;
  ignoreEmpty?: boolean;
  comment?: string | null;
  trim?: boolean;
  ltrim?: boolean;
  rtrim?: boolean;
  maxRows?: number;
  skipLines?: number;
  skipRows?: number;
}

interface Token {
  token: string;
  startCursor: number;
  endCursor: number;
}

const ROW_DELIMITER = /((?:\r\n)|\n|\r)/g;

function escapeRegExp(value: string): string {
  return value.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
}

function isRowDelimiter(token: Token): boolean {
  return token.token === '\r' || token.token === '\n' || token.token === '\r\n';
}

class Scanner {
  cursor = 0;
  lineLength: number;

  constructor(
    public line: string,
    readonly hasMoreData: boolean,
    private readonly nextTokenRegExp: RegExp,
  ) {
    this.lineLength = line.length;
  }

  get hasMoreCharacters(): boolean {
    return this.lineLength > this.cursor;
  }

  get nextNonSpaceToken(): Token | null {
    this.nextTokenRegExp.lastIndex = this.cursor;
    const match = this.nextTokenRegExp.exec(this.line);
    if (!match) return null;
    const token = match[1] as string;
    return { token, startCursor: match.index, endCursor: match.index + token.length - 1 };
  }

  get nextCharacterToken(): Token | null {
    if (this.lineLength <= this.cursor) return null;
    return {
      token: this.line[this.cursor] as string,
      startCursor: this.cursor,
      endCursor: this.cursor,
    };
  }

  get lineFromCursor(): string {
    return this.line.slice(this.cursor);
  }

  advancePastLine(): this | null {
    ROW_DELIMITER.lastIndex = this.cursor;
    const match = ROW_DELIMITER.exec(this.line);
    if (!match) {
      if (this.hasMoreData) return null;
      this.cursor = this.lineLength;
      return this;
    }
    this.cursor = match.index + match[0].length;
    return this;
  }

  advanceTo(cursor: number): void {
    this.cursor = cursor;
  }

  advanceToToken(token: Token): void {
    this.cursor = token.startCursor;
  }

  advancePastToken(token: Token): void {
    this.cursor = token.endCursor + 1;
  }

  truncateToCursor(): void {
    this.line = this.line.slice(this.cursor);
    this.lineLength = this.line.length;
    this.cursor = 0;
  }
}

export class CsvParser {
  private readonly delimiter: string;
  private readonly escapedDelimiter: string;
  private readonly quote: string | boolean | null;
  private readonly escapeChar: string | boolean | null;
  private readonly comment: string | null | undefined;
  private readonly supportsComments: boolean;
  private readonly ignoreEmpty: boolean;
  private readonly format: (column: string) => string;
  private readonly nextTokenRegExp: RegExp;

  private readonly maxRows: number;
  private readonly skipLines: number;
  private readonly skipRows: number;

  private pending = '';
  private rowCount = 0;
  private parsedRowCount = 0;
  private parsedLineCount = 0;

  constructor(options: CsvParserOptions = {}) {
    this.delimiter = options.delimiter ?? ',';
    if (this.delimiter.length > 1) {
      throw new Error('delimiter option must be one character long');
    }
    this.escapedDelimiter = escapeRegExp(this.delimiter);
    this.quote = options.quote === undefined ? '"' : options.quote;
    this.escapeChar = options.escape ?? this.quote;
    this.comment = options.comment;
    this.supportsComments = options.comment !== undefined && options.comment !== null;
    this.ignoreEmpty = options.ignoreEmpty ?? false;
    this.nextTokenRegExp = new RegExp(`([^\\s]|\\r\\n|\\n|\\r|${this.escapedDelimiter})`, 'g');

    if (options.trim) {
      this.format = (column) => column.trim();
    } else if (options.ltrim) {
      this.format = (column) => column.trimStart();
    } else if (options.rtrim) {
      this.format = (column) => column.trimEnd();
    } else {
      this.format = (column) => column;
    }

    this.maxRows = (options.maxRows ?? 0) > 0 ? (options.maxRows as number) : 0;
    this.skipLines = options.skipLines ?? 0;
    this.skipRows = options.skipRows ?? 0;
  }

  /** Feed more text; returns the rows that are now complete. */
  write(text: string): string[][] {
    return this.process(text, true);
  }

  /** Signal the end of the input; returns any remaining rows. */
  end(text = ''): string[][] {
    return this.process(text, false);
  }

  // -------------------------------------------------------------------------

  private get hasHitRowLimit(): boolean {
    return this.maxRows > 0 && this.rowCount >= this.maxRows;
  }

  private process(text: string, hasMoreData: boolean): string[][] {
    if (this.hasHitRowLimit) return [];
    const data = this.pending + text;
    if (!data) return [];

    const { line, rows } = this.parse(data, hasMoreData);
    this.pending = line;

    const emitted: string[][] = [];
    for (const row of rows) {
      if (this.hasHitRowLimit) break;
      this.parsedLineCount += 1;
      if (this.parsedLineCount <= this.skipLines) continue;
      this.rowCount += 1;
      this.parsedRowCount += 1;
      if (this.parsedRowCount > this.skipRows) {
        emitted.push(row);
      } else {
        // skipped because of skipRows option: remove from total row count
        this.rowCount -= 1;
      }
    }
    return emitted;
  }

  private parse(data: string, hasMoreData: boolean): { line: string; rows: string[][] } {
    // Catches EFBBBF (UTF-8 BOM) because the buffer-to-string conversion translates it to FEFF
    const line = data.charCodeAt(0) === 0xfeff ? data.slice(1) : data;
    const scanner = new Scanner(line, hasMoreData, this.nextTokenRegExp);
    const rows: string[][] = [];

    if (this.supportsComments) {
      for (
        let nextToken = scanner.nextCharacterToken;
        nextToken !== null;
        nextToken = scanner.nextCharacterToken
      ) {
        if (nextToken.token === this.comment) {
          if (scanner.advancePastLine() === null) {
            return { line: scanner.lineFromCursor, rows };
          }
          if (!scanner.hasMoreCharacters) {
            return { line: scanner.lineFromCursor, rows };
          }
          scanner.truncateToCursor();
        } else if (!this.parseRow(scanner, rows)) {
          break;
        }
      }
    } else {
      while (this.parseRow(scanner, rows)) {
        // keep going until no complete row is left
      }
    }
    return { line: scanner.line, rows };
  }

  private parseRow(scanner: Scanner, rows: string[][]): boolean {
    if (!scanner.nextNonSpaceToken) return false;
    const row = this.parseColumns(scanner);
    if (row === null) return false;
    if (this.ignoreEmpty && row.join('').replace(/\s+/g, '') === '') return true;
    rows.push(row);
    return true;
  }

  private isDelimiter(token: Token): boolean {
    return token.token === this.delimiter;
  }

  private parseColumns(scanner: Scanner): string[] | null {
    const { hasMoreData } = scanner;
    const columns: string[] = [];

    // a row may start with an empty column
    let currentToken = scanner.nextNonSpaceToken;
    if (currentToken !== null && this.isDelimiter(currentToken)) {
      columns.push('');
      currentToken = scanner.nextNonSpaceToken;
    }

    while (currentToken) {
      if (isRowDelimiter(currentToken)) {
        scanner.advancePastToken(currentToken);
        // if ends with CR and there is more data, keep unparsed due to possible
        // coming LF in CRLF
        if (!scanner.hasMoreCharacters && currentToken.token === '\r' && hasMoreData) {
          return null;
        }
        scanner.truncateToCursor();
        return columns;
      }

      if (!this.shouldSkipColumnParse(scanner, currentToken, columns)) {
        const item = this.parseColumn(scanner);
        if (item === null) return null;
        columns.push(item);
      }
      currentToken = scanner.nextNonSpaceToken;
    }

    if (!hasMoreData) {
      scanner.truncateToCursor();
      return columns;
    }
    return null;
  }

  private shouldSkipColumnParse(scanner: Scanner, currentToken: Token, columns: string[]): boolean {
    if (!this.isDelimiter(currentToken)) return false;
    scanner.advancePastToken(currentToken);
    // if the delimiter is at the end of a line
    const nextToken = scanner.nextCharacterToken;
    if (!scanner.hasMoreCharacters || (nextToken !== null && isRowDelimiter(nextToken))) {
      columns.push('');
      return true;
    }
    if (nextToken !== null && this.isDelimiter(nextToken)) {
      columns.push('');
      return true;
    }
    return false;
  }

  private parseColumn(scanner: Scanner): string | null {
    const nextNonSpaceToken = scanner.nextNonSpaceToken;
    if (nextNonSpaceToken !== null && nextNonSpaceToken.token === this.quote) {
      scanner.advanceToToken(nextNonSpaceToken);
      return this.parseQuotedColumn(scanner);
    }
    return this.parseNonQuotedColumn(scanner);
  }

  private parseNonQuotedColumn(scanner: Scanner): string | null {
    if (!scanner.hasMoreCharacters) return null;
    const start = scanner.cursor;
    let nextToken = scanner.nextCharacterToken;
    while (nextToken && !this.isDelimiter(nextToken) && !isRowDelimiter(nextToken)) {
      scanner.advancePastToken(nextToken);
      nextToken = scanner.nextCharacterToken;
    }
    return this.format(scanner.line.slice(start, scanner.cursor));
  }

  private parseQuotedColumn(scanner: Scanner): string | null {
    if (!scanner.hasMoreCharacters) return null;

    const originalCursor = scanner.cursor;
    const { foundClosingQuote, column } = this.gatherDataBetweenQuotes(scanner);
    if (!foundClosingQuote) {
      // reset the cursor to the original
      scanner.advanceTo(originalCursor);
      // if we didn't find a closing quote but we potentially have more data then skip the
      // parsing and return the original scanner.
      if (!scanner.hasMoreData) {
        throw new Error(
          `Parse Error: missing closing: '${this.quote || ''}' in line: at '${scanner.lineFromCursor.replace(/[\r\n]/g, "\\n'")}'`,
        );
      }
      return null;
    }
    this.checkForMalformedColumn(scanner);
    return column;
  }

  private gatherDataBetweenQuotes(scanner: Scanner): {
    column: string;
    foundClosingQuote: boolean;
  } {
    let foundStartingQuote = false;
    let foundClosingQuote = false;
    const characters: string[] = [];

    let nextToken = scanner.nextCharacterToken;
    for (; !foundClosingQuote && nextToken !== null; nextToken = scanner.nextCharacterToken) {
      const isQuote = nextToken.token === this.quote;
      // ignore first quote
      if (!foundStartingQuote && isQuote) {
        foundStartingQuote = true;
      } else if (foundStartingQuote) {
        if (nextToken.token === this.escapeChar) {
          // advance past the escape character so we can get the next one in line
          scanner.advancePastToken(nextToken);
          const tokenFollowingEscape = scanner.nextCharacterToken;
          // if the character following the escape is a quote character then just add
          // the quote and advance to that character
          if (
            tokenFollowingEscape !== null &&
            (tokenFollowingEscape.token === this.quote ||
              tokenFollowingEscape.token === this.escapeChar)
          ) {
            characters.push(tokenFollowingEscape.token);
            nextToken = tokenFollowingEscape;
          } else if (isQuote) {
            // if the escape is also a quote then we found our closing quote and finish early
            foundClosingQuote = true;
          } else {
            // otherwise add the escape token to the characters since it wasn't escaping anything
            characters.push(nextToken.token);
          }
        } else if (isQuote) {
          // we found our closing quote!
          foundClosingQuote = true;
        } else {
          characters.push(nextToken.token);
        }
      }
      scanner.advancePastToken(nextToken);
    }
    return { column: this.format(characters.join('')), foundClosingQuote };
  }

  private checkForMalformedColumn(scanner: Scanner): void {
    const nextNonSpaceToken = scanner.nextNonSpaceToken;
    if (nextNonSpaceToken) {
      if (!this.isDelimiter(nextNonSpaceToken) && !isRowDelimiter(nextNonSpaceToken)) {
        // if the final quote was NOT followed by a column (,) or row(\n) delimiter then it's a
        // bad column - only part of the column was quoted
        const linePreview = scanner.lineFromCursor.slice(0, 10).replace(/[\r\n]/g, "\\n'");
        throw new Error(
          `Parse Error: expected: '${this.escapedDelimiter}' OR new line got: '${nextNonSpaceToken.token}'. at '${linePreview}`,
        );
      }
      scanner.advanceToToken(nextNonSpaceToken);
    } else if (!scanner.hasMoreData) {
      scanner.advancePastLine();
    }
  }
}
