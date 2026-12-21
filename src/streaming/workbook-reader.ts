import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import fs from 'node:fs';
import { unzip } from '../utils/stream/zip.js';
import iterateStream from '../utils/stream/iterate-stream.js';
import parseSax from '../utils/helpers/parse-sax.js';

import StyleManager from '../formats/xlsx/xml/style/styles-xform.js';
import WorkbookXform, { type WorkbookXformModel } from '../formats/xlsx/xml/book/workbook-xform.js';
import RelationshipsXform from '../formats/xlsx/xml/core/relationships-xform.js';
import type { RelationshipModel } from '../formats/xlsx/xml/core/relationship-xform.js';

import { WorksheetReader } from './worksheet-reader.js';
import HyperlinkReader from './hyperlink-reader.js';

// ---------------------------------------------------------------------------
// WorkbookReader
// ---------------------------------------------------------------------------

export interface WorkbookStreamReaderOptions {
  worksheets?: 'emit' | 'ignore';
  sharedStrings?: 'cache' | 'emit' | 'ignore';
  hyperlinks?: 'cache' | 'emit' | 'ignore';
  styles?: 'cache' | 'ignore';
  entries?: 'emit' | 'ignore';
  [key: string]: unknown;
}

interface ParseEvent {
  eventType: 'shared-strings' | 'worksheet' | 'hyperlinks';
  value: unknown;
}

type ParseItem = ParseEvent | { index: number; text: unknown };

interface RichTextRun {
  font: Record<string, unknown> | null;
  text: string | null;
}

interface ZipEntryStream extends Readable {
  path: string;
  autodrain?: () => void;
}

export class WorkbookReader extends EventEmitter {
  static Options: Record<string, string[]>;
  input: string | Readable | undefined;
  options: WorkbookStreamReaderOptions;
  styles: StyleManager;
  stream: Readable | undefined;
  sharedStrings: unknown[] | undefined;
  workbookRels: RelationshipModel[] | undefined;
  model: Partial<WorkbookXformModel>;
  properties?: { model?: { date1904?: boolean } };

  constructor(input?: string | Readable, options: WorkbookStreamReaderOptions = {}) {
    super();

    this.input = input;

    this.options = {
      worksheets: 'emit',
      sharedStrings: 'cache',
      hyperlinks: 'ignore',
      styles: 'ignore',
      entries: 'ignore',
      ...options,
    };

    this.styles = new StyleManager();
    this.styles.init();
    this.sharedStrings = undefined;
    this.model = {};
  }

  _getStream(input: string | Readable | undefined): Readable {
    if (input instanceof Readable) {
      return input;
    }
    if (typeof input === 'string') {
      return fs.createReadStream(input);
    }
    throw new Error(`Could not recognise input: ${input}`);
  }

  async read(input?: string | Readable, options?: WorkbookStreamReaderOptions) {
    try {
      for await (const item of this.parse(input, options)) {
        if ('eventType' in item) {
          const { eventType, value } = item;
          switch (eventType) {
            case 'shared-strings':
              this.emit(eventType, value);
              break;
            case 'worksheet':
              this.emit(eventType, value);
              if (value instanceof WorksheetReader) {
                await value.read();
              }
              break;
            case 'hyperlinks':
              this.emit(eventType, value);
              break;
            default:
              break;
          }
        }
      }
      this.emit('end');
      this.emit('finished');
    } catch (error: unknown) {
      this.emit('error', error);
    }
  }

  async *[Symbol.asyncIterator]() {
    for await (const item of this.parse(undefined, undefined)) {
      if (
        'eventType' in item &&
        item.eventType === 'worksheet' &&
        item.value instanceof WorksheetReader
      ) {
        yield item.value;
      }
    }
  }

  async *parse(
    input?: string | Readable,
    options?: WorkbookStreamReaderOptions,
  ): AsyncGenerator<ParseItem> {
    if (options) this.options = options;
    const stream = (this.stream = this._getStream(input ?? this.input));
    const chunks: Uint8Array[] = [];
    for await (const chunk of stream) {
      if (chunk instanceof Uint8Array) {
        chunks.push(chunk);
      } else if (typeof chunk === 'string') {
        chunks.push(Buffer.from(chunk));
      }
    }
    const files = unzip(Buffer.concat(chunks));

    // worksheets, deferred for parsing after shared strings reading
    const waitingWorkSheets: { sheetNo: string; entry: ZipEntryStream }[] = [];

    for (const [path, buf] of Object.entries(files)) {
      const entry: ZipEntryStream = Object.assign(Readable.from(buf), { path });
      let match: RegExpMatchArray | null;
      switch (path) {
        case '_rels/.rels':
          break;
        case 'xl/_rels/workbook.xml.rels':
          await this._parseRels(entry);
          break;
        case 'xl/workbook.xml':
          await this._parseWorkbook(entry);
          break;
        case 'xl/sharedStrings.xml':
          yield* this._parseSharedStrings(entry);
          break;
        case 'xl/styles.xml':
          await this._parseStyles(entry);
          break;
        default:
          if ((match = path.match(/xl\/worksheets\/sheet(\d+)[.]xml/))) {
            const sheetNo = match[1] as string;
            if (this.sharedStrings && this.workbookRels) {
              yield* this._parseWorksheet(iterateStream(entry), sheetNo);
            } else {
              waitingWorkSheets.push({ sheetNo, entry });
            }
          } else if ((match = path.match(/xl\/worksheets\/_rels\/sheet(\d+)[.]xml.rels/))) {
            yield* this._parseHyperlinks(iterateStream(entry), match[1] as string);
          }
          break;
      }
    }

    for (const { sheetNo, entry } of waitingWorkSheets) {
      yield* this._parseWorksheet(iterateStream(entry), sheetNo);
    }
  }

  _emitEntry(payload: Record<string, unknown>) {
    if (this.options.entries === 'emit') {
      this.emit('entry', payload);
    }
  }

  async _parseRels(entry: ZipEntryStream) {
    const xform = new RelationshipsXform();
    const rels: unknown = await xform.parseStream(iterateStream(entry));
    if (Array.isArray(rels)) {
      this.workbookRels = rels.filter(
        (r): r is RelationshipModel => typeof r === 'object' && r !== null,
      );
    }
  }

  async _parseWorkbook(entry: ZipEntryStream) {
    this._emitEntry({ type: 'workbook' });

    const workbook = new WorkbookXform();
    await workbook.parseStream(iterateStream(entry));

    this.properties = workbook.map.workbookPr;
    this.model = workbook.model;
  }

  async *_parseSharedStrings(entry: ZipEntryStream) {
    this._emitEntry({ type: 'shared-strings' });
    switch (this.options.sharedStrings) {
      case 'cache':
        this.sharedStrings = [];
        break;
      case 'emit':
        break;
      default:
        return;
    }

    let text: string | null = null;
    let richText: RichTextRun[] = [];
    let index = 0;
    let font: Record<string, unknown> | null = null;
    for await (const events of parseSax(iterateStream(entry))) {
      for (const event of events) {
        if (event.eventType === 'opentag') {
          const node = event.value;
          switch (node.name) {
            case 'b':
              font = font ?? {};
              font.bold = true;
              break;
            case 'charset':
              font = font ?? {};
              font.charset = parseInt(node.attributes.val ?? '', 10);
              break;
            case 'color': {
              font = font ?? {};
              const color: Record<string, unknown> = {};
              font.color = color;
              if (node.attributes.rgb) {
                color.argb = node.attributes.rgb;
              }
              if (node.attributes.val) {
                color.argb = node.attributes.val;
              }
              if (node.attributes.theme) {
                color.theme = node.attributes.theme;
              }
              break;
            }
            case 'family':
              font = font ?? {};
              font.family = parseInt(node.attributes.val ?? '', 10);
              break;
            case 'i':
              font = font ?? {};
              font.italic = true;
              break;
            case 'outline':
              font = font ?? {};
              font.outline = true;
              break;
            case 'rFont':
              font = font ?? {};
              font.name = node.attributes.val;
              break;
            case 'si':
              font = null;
              richText = [];
              text = null;
              break;
            case 'sz':
              font = font ?? {};
              font.size = parseInt(node.attributes.val ?? '', 10);
              break;
            case 't':
              text = null;
              break;
            case 'u':
              font = font ?? {};
              font.underline = true;
              break;
            case 'vertAlign':
              font = font ?? {};
              font.vertAlign = node.attributes.val;
              break;
            default:
              break;
          }
        } else if (event.eventType === 'text') {
          text = text ? text + event.value : event.value;
        } else {
          switch (event.value.name) {
            case 'r':
              richText.push({ font, text });

              font = null;
              text = null;
              break;
            case 'si':
              if (this.options.sharedStrings === 'cache') {
                this.sharedStrings?.push(richText.length ? { richText } : text);
              } else if (this.options.sharedStrings === 'emit') {
                yield { index: index++, text: richText.length ? { richText } : text };
              }

              richText = [];
              font = null;
              text = null;
              break;
            default:
              break;
          }
        }
      }
    }
  }

  async _parseStyles(entry: ZipEntryStream) {
    this._emitEntry({ type: 'styles' });
    if (this.options.styles === 'cache') {
      this.styles = new StyleManager();
      await this.styles.parseStream(iterateStream(entry));
    }
  }

  *_parseWorksheet(iterator: AsyncIterable<unknown>, sheetNo: string): Generator<ParseEvent> {
    this._emitEntry({ type: 'worksheet', id: sheetNo });
    const worksheetReader = new WorksheetReader({
      workbook: this,
      id: sheetNo,
      iterator,
      options: this.options,
    });

    const matchingRel = (this.workbookRels ?? []).find(
      (rel) => rel.Target === `worksheets/sheet${sheetNo}.xml`,
    );
    const sheets = this.model.sheets ?? [];
    const matchingSheet = matchingRel
      ? sheets.find((sheet) => sheet.rId === matchingRel.Id)
      : undefined;
    if (matchingSheet) {
      if (matchingSheet.id !== undefined) worksheetReader.id = matchingSheet.id;
      worksheetReader.name = matchingSheet.name;
      if (matchingSheet.state !== undefined) worksheetReader.state = matchingSheet.state;
    }
    if (this.options.worksheets === 'emit') {
      yield { eventType: 'worksheet', value: worksheetReader };
    }
  }

  *_parseHyperlinks(iterator: AsyncIterable<unknown>, sheetNo: string): Generator<ParseEvent> {
    this._emitEntry({ type: 'hyperlinks', id: sheetNo });
    const hyperlinksReader = new HyperlinkReader({
      workbook: this,
      id: sheetNo,
      iterator,
      options: this.options,
    });
    if (this.options.hyperlinks === 'emit') {
      yield { eventType: 'hyperlinks', value: hyperlinksReader };
    }
  }
}

// for reference - these are the valid values for options
WorkbookReader.Options = {
  worksheets: ['emit', 'ignore'],
  sharedStrings: ['cache', 'emit', 'ignore'],
  hyperlinks: ['cache', 'emit', 'ignore'],
  styles: ['cache', 'ignore'],
  entries: ['emit', 'ignore'],
};

export default WorkbookReader;
