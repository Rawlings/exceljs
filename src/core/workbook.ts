import { Worksheet, type WorksheetModel, type WorksheetOptions } from './worksheet.js';
import type { ImagePayload, Image } from './image.js';
import { DefinedNames, type DefinedNamesModel } from './defined-names.js';
import { XLSX } from '../formats/xlsx/xlsx.js';
import { CSV } from '../formats/csv/csv.js';
import type { WorkbookLike, WorksheetLike } from './internal-types.js';

// Workbook requirements
//  Load and Save from file and stream
//  Access/Add/Delete individual worksheets
//  Manage String table, Hyperlink table, etc.
//  Manage scaffolding for contained objects to write to/read from

export interface WorkbookProperties {
  date1904: boolean;
}

export interface WorkbookView {
  x: number;
  y: number;
  width: number;
  height: number;
  firstSheet: number;
  activeTab: number;
  visibility: string;
}

export interface CalculationProperties {
  fullCalcOnLoad: boolean;
}

export interface WorkbookModel {
  creator: string;
  lastModifiedBy: string;
  lastPrinted: Date;
  created: Date;
  modified: Date;
  properties: WorkbookProperties;
  worksheets: (WorksheetModel | null | Record<string, unknown>)[];
  sheets: (WorksheetModel | null | Record<string, unknown>)[];
  definedNames: DefinedNamesModel;
  views: WorkbookView[];
  company: string;
  manager: string;
  title: string;
  subject: string;
  keywords: string;
  category: string;
  description: string;
  language: string;
  revision: number | Date;
  contentStatus: string;
  themes: unknown;
  media: Image[];
  pivotTables?: unknown[];
  calcProperties?: Partial<CalculationProperties>;
}

export class Workbook implements WorkbookLike {
  // Field declaration order mirrors the order the original assigns them (own-property order);
  // `declare`d fields only come into existence once assigned, as in the original.
  category: string;
  company: string;
  created: Date;
  description: string;
  keywords: string;
  manager: string;
  modified: Date;
  properties: WorkbookProperties;
  calcProperties: CalculationProperties;
  _worksheets: (Worksheet | undefined)[];
  subject: string;
  title: string;
  views: WorkbookView[];
  media: Image[];
  pivotTables: unknown[];
  _definedNames: DefinedNames;
  declare creator: string;
  declare lastModifiedBy: string;
  declare lastPrinted: Date;
  declare _xlsx: XLSX | undefined;
  declare _csv: CSV | undefined;
  declare _themes: unknown;
  declare language: string;
  declare revision: number | Date;
  declare contentStatus: string;

  constructor() {
    this.category = '';
    this.company = '';
    this.created = new Date();
    this.description = '';
    this.keywords = '';
    this.manager = '';
    this.modified = this.created;
    // (the typings declare the members of these, but nothing is defaulted at runtime)
    this.properties = {} as WorkbookProperties;
    this.calcProperties = {} as CalculationProperties;
    this._worksheets = [];
    this.subject = '';
    this.title = '';
    this.views = [];
    this.media = [];
    this.pivotTables = [];
    this._definedNames = new DefinedNames();
  }

  get xlsx() {
    this._xlsx ??= new XLSX(this);
    return this._xlsx;
  }

  get csv() {
    this._csv ??= new CSV(this);
    return this._csv;
  }

  get nextId() {
    // find the next unique spot to add worksheet
    for (let i = 1; i < this._worksheets.length; i++) {
      if (!this._worksheets[i]) {
        return i;
      }
    }
    return this._worksheets.length || 1;
  }

  addWorksheet(name?: string, options?: Record<string, unknown> | string): Worksheet {
    const id = this.nextId;

    // if options is a color, call it tabColor (and signal deprecated message)
    if (options) {
      if (typeof options === 'string') {
        // eslint-disable-next-line no-console
        console.trace(
          'tabColor argument is now deprecated. Please use workbook.addWorksheet(name, {properties: { tabColor: { argb: "rbg value" } }',
        );
        options = {
          properties: {
            tabColor: { argb: options },
          },
        };
      } else if (options.argb || options.theme || options.indexed) {
        // eslint-disable-next-line no-console
        console.trace(
          'tabColor argument is now deprecated. Please use workbook.addWorksheet(name, {properties: { tabColor: { ... } }',
        );
        options = {
          properties: {
            tabColor: options,
          },
        };
      }
    }

    const lastOrderNo = this._worksheets.reduce(
      (acc: number, ws) =>
        ws && typeof ws.orderNo === 'number' && ws.orderNo > acc ? ws.orderNo : acc,
      0,
    );
    const worksheetOptions: WorksheetOptions = Object.assign({}, options, {
      id,
      name,
      orderNo: lastOrderNo + 1,
      workbook: this,
    });

    const worksheet = new Worksheet(worksheetOptions);

    this._worksheets[id] = worksheet;
    return worksheet;
  }

  removeWorksheetEx(worksheet: Worksheet | WorksheetLike) {
    delete this._worksheets[worksheet.id as number];
  }

  removeWorksheet(id: number | string) {
    const worksheet = this.getWorksheet(id);
    if (worksheet) {
      worksheet.destroy();
    }
  }

  getWorksheet(id?: number | string): Worksheet | undefined {
    if (id === undefined) {
      return this._worksheets.find(Boolean);
    }
    if (typeof id === 'number') {
      return this._worksheets[id];
    }
    if (typeof id === 'string') {
      return this._worksheets.find((worksheet) => worksheet && worksheet.name === id);
    }
    return undefined;
  }

  get worksheets(): Worksheet[] {
    // return a clone of _worksheets
    return this._worksheets
      .slice(1)
      .filter((ws): ws is Worksheet => Boolean(ws))
      .toSorted((a, b) => (a.orderNo ?? Number.NaN) - (b.orderNo ?? Number.NaN));
  }

  eachSheet(iteratee: (sheet: Worksheet, id: number) => void) {
    this.worksheets.forEach((sheet) => {
      iteratee(sheet, sheet.id);
    });
  }

  get definedNames() {
    return this._definedNames;
  }

  clearThemes() {
    // Note: themes are not an exposed feature, meddle at your peril!
    this._themes = undefined;
  }

  addImage(image: ImagePayload): number {
    // TODO:  validation?
    const id = this.media.length;
    this.media.push(Object.assign({}, image, { type: 'image' }));
    return id;
  }

  getImage(id: number): Image {
    return this.media[id];
  }

  get model(): WorkbookModel {
    return {
      creator: this.creator || 'Unknown',
      lastModifiedBy: this.lastModifiedBy || 'Unknown',
      lastPrinted: this.lastPrinted,
      created: this.created,
      modified: this.modified,
      properties: this.properties,
      worksheets: this.worksheets.map((worksheet) => worksheet.model),
      sheets: this.worksheets.map((ws) => ws.model).filter(Boolean),
      definedNames: this._definedNames.model,
      views: this.views,
      company: this.company,
      manager: this.manager,
      title: this.title,
      subject: this.subject,
      keywords: this.keywords,
      category: this.category,
      description: this.description,
      language: this.language,
      revision: this.revision,
      contentStatus: this.contentStatus,
      themes: this._themes,
      media: this.media,
      pivotTables: this.pivotTables,
      calcProperties: this.calcProperties,
    };
  }

  set model(value: WorkbookModel) {
    this.creator = value.creator;
    this.lastModifiedBy = value.lastModifiedBy;
    this.lastPrinted = value.lastPrinted;
    this.created = value.created;
    this.modified = value.modified;
    this.company = value.company;
    this.manager = value.manager;
    this.title = value.title;
    this.subject = value.subject;
    this.keywords = value.keywords;
    this.category = value.category;
    this.description = value.description;
    this.language = value.language;
    this.revision = value.revision;
    this.contentStatus = value.contentStatus;

    this.properties = value.properties;
    this.calcProperties = value.calcProperties as CalculationProperties;
    this._worksheets = [];
    value.worksheets.forEach((worksheetModel) => {
      const { id, name, state } = worksheetModel as WorksheetModel;
      const orderNo = value.sheets?.findIndex((ws) => (ws as WorksheetModel).id === id);
      const worksheet = (this._worksheets[id] = new Worksheet({
        id,
        name,
        orderNo,
        state,
        workbook: this,
      }));
      worksheet.model = worksheetModel as WorksheetModel;
    });

    (this._definedNames as { model: unknown }).model = value.definedNames;
    this.views = value.views;
    this._themes = value.themes;
    this.media = value.media ?? [];
    this.pivotTables = value.pivotTables ?? [];
  }
}

export default Workbook;
