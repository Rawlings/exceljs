import { EventEmitter } from 'node:events';

import utils from '../utils/helpers/utils.js';
import parseSax from '../utils/helpers/parse-sax.js';
import colCache from '../utils/data/col-cache.js';
import { Range as Dimensions } from '../core/range.js';

import { Row } from '../core/row.js';
import { Column } from '../core/column.js';
import type { CellLike } from '../core/internal-types.js';
import type { CellErrorValue, CellValue } from '../core/cell.js';

// ---------------------------------------------------------------------------
// WorksheetReader
// ---------------------------------------------------------------------------

export interface WorksheetReaderOptions {
  workbook: {
    sharedStrings?: unknown[];
    styles?: { getStyleModel(id: number): Record<string, unknown> | null | undefined };
    properties?: { model?: { date1904?: boolean } };
  };
  id: number | string;
  iterator: AsyncIterable<unknown>;
  options: {
    worksheets?: string;
    hyperlinks?: string;
    [key: string]: unknown;
  };
}

interface WorksheetHyperlink {
  ref: string | undefined;
  rId: string | undefined;
}

type WorksheetEvent =
  | { eventType: 'row'; value: Row }
  | { eventType: 'hyperlink'; value: WorksheetHyperlink };

interface TextAccumulator {
  text: string;
}

interface CellState {
  ref: string;
  s: number;
  t: string | undefined;
  f?: TextAccumulator;
  v?: TextAccumulator;
}

interface ColumnDefinition {
  min: number;
  max: number;
  width: number;
  styleId: number;
}

export class WorksheetReader extends EventEmitter {
  workbook: WorksheetReaderOptions['workbook'];
  id: number | string;
  iterator: AsyncIterable<unknown>;
  options: WorksheetReaderOptions['options'];
  name: string;
  state?: string;
  _columns: Column[] | null;
  _keys: Record<string, Column | undefined>;
  _dimensions: Dimensions;
  hyperlinks: Record<string, Record<string, unknown> | undefined> | undefined;

  constructor(options: Partial<WorksheetReaderOptions> = {}) {
    super();

    this.workbook = options.workbook ?? {};
    this.id = options.id ?? 1;
    this.iterator = options.iterator ?? (async function* () {})();
    this.options = options.options ?? {};

    // and a name
    this.name = `Sheet${this.id}`;

    // column definitions
    this._columns = null;
    this._keys = {};

    // keep a record of dimensions
    this._dimensions = new Dimensions();
  }

  // destroy - not a valid operation for a streaming writer
  // even though some streamers might be able to, it's a bad idea.
  destroy() {
    throw new Error('Invalid Operation: destroy');
  }

  // return the current dimensions of the writer
  get dimensions() {
    return this._dimensions;
  }

  // =========================================================================
  // Columns

  // get the current columns array.
  get columns() {
    return this._columns;
  }

  // get a single column by col number. If it doesn't exist, it and any gaps before it
  // are created.
  getColumn(c: number | string): Column {
    if (typeof c === 'string') {
      // if it matches a key'd column, return that
      const col = this._keys[c];
      if (col) {
        return col;
      }

      // otherise, assume letter
      c = colCache.l2n(c);
    }
    this._columns ??= [];
    if (c > this._columns.length) {
      let n = this._columns.length + 1;
      while (n <= c) {
        this._columns.push(new Column(this, n++));
      }
    }
    return this._columns[c - 1];
  }

  getColumnKey(key: string): Column | undefined {
    return this._keys[key];
  }

  setColumnKey(key: string, value: Column) {
    this._keys[key] = value;
  }

  deleteColumnKey(key: string) {
    delete this._keys[key];
  }

  eachColumnKey(f: (column: Column, key: string) => void) {
    Object.entries(this._keys).forEach(([key, column]) => {
      if (column) f(column, key);
    });
  }

  async read() {
    try {
      for await (const events of this.parse()) {
        for (const { eventType, value } of events) {
          this.emit(eventType, value);
        }
      }
      this.emit('finished');
    } catch (error: unknown) {
      this.emit('error', error);
    }
  }

  async *[Symbol.asyncIterator]() {
    for await (const events of this.parse()) {
      for (const { eventType, value } of events) {
        if (eventType === 'row') {
          yield value;
        }
      }
    }
  }

  async *parse(): AsyncGenerator<WorksheetEvent[]> {
    const { iterator, options } = this;
    let emitSheet = false;
    let emitHyperlinks = false;
    let hyperlinks: Record<string, Record<string, unknown> | undefined> | null = null;

    switch (options.worksheets) {
      case 'emit':
        emitSheet = true;
        break;
      case 'prep':
      default:
        break;
    }
    switch (options.hyperlinks) {
      case 'emit':
        emitHyperlinks = true;
        break;
      case 'cache':
        this.hyperlinks = hyperlinks = {};
        break;
      default:
        break;
    }
    if (!emitSheet && !emitHyperlinks && !hyperlinks) {
      return;
    }

    // references
    const { sharedStrings, styles, properties } = this.workbook;

    // xml position
    let inCols = false;
    let inRows = false;
    let inHyperlinks = false;

    // parse state
    let cols: ColumnDefinition[] = [];
    let row: Row | null = null;
    let c: CellState | null = null;
    let current: TextAccumulator | null = null;
    for await (const events of parseSax(iterator)) {
      const worksheetEvents: WorksheetEvent[] = [];
      for (const event of events) {
        if (event.eventType === 'opentag') {
          const node = event.value;
          if (emitSheet) {
            switch (node.name) {
              case 'cols':
                inCols = true;
                cols = [];
                break;
              case 'sheetData':
                inRows = true;
                break;

              case 'col':
                if (inCols) {
                  cols.push({
                    min: parseInt(node.attributes.min ?? '', 10),
                    max: parseInt(node.attributes.max ?? '', 10),
                    width: parseFloat(node.attributes.width ?? ''),
                    styleId: parseInt(node.attributes.style || '0', 10),
                  });
                }
                break;

              case 'row':
                if (inRows) {
                  const r = parseInt(node.attributes.r ?? '', 10);
                  row = new Row(this, r);
                  if (node.attributes.ht) {
                    row.height = parseFloat(node.attributes.ht);
                  }
                  if (node.attributes.s) {
                    const styleId = parseInt(node.attributes.s, 10);
                    const style = styles?.getStyleModel(styleId);
                    if (style) {
                      row.style = style;
                    }
                  }
                }
                break;
              case 'c':
                if (row) {
                  c = {
                    ref: node.attributes.r ?? '',
                    s: parseInt(node.attributes.s ?? '', 10),
                    t: node.attributes.t,
                  };
                }
                break;
              case 'f':
                if (c) {
                  current = c.f = { text: '' };
                }
                break;
              case 'v':
                if (c) {
                  current = c.v = { text: '' };
                }
                break;
              case 'is':
              case 't':
                if (c) {
                  current = c.v = { text: '' };
                }
                break;
              default:
                break;
            }
          }

          // =================================================================
          //
          if (emitHyperlinks || hyperlinks) {
            switch (node.name) {
              case 'hyperlinks':
                inHyperlinks = true;
                break;
              case 'hyperlink':
                if (inHyperlinks) {
                  const hyperlink = {
                    ref: node.attributes.ref,
                    rId: node.attributes['r:id'],
                  };
                  if (emitHyperlinks) {
                    worksheetEvents.push({ eventType: 'hyperlink', value: hyperlink });
                  } else if (hyperlinks && hyperlink.ref !== undefined) {
                    hyperlinks[hyperlink.ref] = hyperlink;
                  }
                }
                break;
              default:
                break;
            }
          }
        } else if (event.eventType === 'text') {
          // only text data is for sheet values
          if (emitSheet && current) {
            current.text += event.value;
          }
        } else {
          const node = event.value;
          if (emitSheet) {
            switch (node.name) {
              case 'cols':
                inCols = false;
                this._columns = Column.fromModel(this, cols);
                break;
              case 'sheetData':
                inRows = false;
                break;

              case 'row':
                if (row) {
                  this._dimensions.expandRow(row);
                  worksheetEvents.push({ eventType: 'row', value: row });
                }
                row = null;
                break;

              case 'c':
                if (row && c) {
                  const address = colCache.decodeAddress(c.ref);
                  const cell = row.getCell(address.col);
                  if (c.s) {
                    const style = styles?.getStyleModel(c.s);
                    if (style) {
                      cell.style = style;
                    }
                  }

                  if (c.f) {
                    const cellValue: { formula: string; result?: string | number } = {
                      formula: c.f.text,
                    };
                    if (c.v) {
                      if (c.t === 'str') {
                        cellValue.result = utils.xmlDecode(c.v.text);
                      } else {
                        cellValue.result = parseFloat(c.v.text);
                      }
                    }
                    cell.value = cellValue as CellValue;
                  } else if (c.v) {
                    switch (c.t) {
                      case 's': {
                        const index = parseInt(c.v.text, 10);
                        if (sharedStrings) {
                          cell.value = sharedStrings[index] as CellValue;
                        } else {
                          // not part of the public CellValue union, but this is what the cell
                          // type detection recognises as a (not yet resolved) shared string
                          cell.value = { sharedString: index } as unknown as CellValue;
                        }
                        break;
                      }

                      case 'inlineStr':
                      case 'str':
                        cell.value = utils.xmlDecode(c.v.text);
                        break;

                      case 'e':
                        cell.value = { error: c.v.text as CellErrorValue['error'] };
                        break;

                      case 'b':
                        cell.value = parseInt(c.v.text, 10) !== 0;
                        break;

                      default:
                        if (utils.isDateFmt(cell.numFmt ?? '')) {
                          cell.value = utils.excelToDate(
                            parseFloat(c.v.text),
                            properties?.model?.date1904,
                          );
                        } else {
                          cell.value = parseFloat(c.v.text);
                        }
                        break;
                    }
                  }
                  if (hyperlinks) {
                    const hyperlink = hyperlinks[c.ref];
                    if (hyperlink) {
                      // NB: `text` is a getter-only accessor on Cell, so (as in the original
                      // implementation) this assignment throws a TypeError at runtime.
                      (cell as CellLike).text = cell.value as string | undefined;
                      cell.value = undefined;
                      (cell as CellLike).hyperlink = hyperlink as unknown as string;
                    }
                  }
                  c = null;
                }
                break;
              default:
                break;
            }
          }
          if ((emitHyperlinks || hyperlinks) && node.name === 'hyperlinks') {
            inHyperlinks = false;
          }
        }
      }
      if (worksheetEvents.length > 0) {
        yield worksheetEvents;
      }
    }
  }
}

export default WorksheetReader;
