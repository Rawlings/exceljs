import { Workbook } from './core/workbook.js';
import { Worksheet } from './core/worksheet.js';
import { Row } from './core/row.js';
import { Column } from './core/column.js';
import { Cell } from './core/cell.js';
import { Range } from './core/range.js';
import { Table } from './core/table.js';
import { ModelContainer } from './core/modelcontainer.js';
import { WorkbookWriter } from './streaming/workbook-writer.js';
import { WorkbookReader } from './streaming/workbook-reader.js';
import {
  DocumentType,
  ErrorValue,
  FormulaType,
  PaperSize,
  ReadingOrder,
  RelationshipType,
  ValueType,
} from './core/enums.js';

export {
  Workbook,
  Worksheet,
  Row,
  Column,
  Cell,
  Range,
  Table,
  ModelContainer,
  WorkbookWriter,
  WorkbookReader,
};

export * from './core/enums.js';
export type * from './core/cell.js';
export type * from './core/row.js';
export type * from './core/column.js';
export type * from './core/worksheet.js';
export type * from './core/workbook.js';
export type * from './core/data-validations.js';
export type * from './core/range.js';
export type * from './core/table.js';
export type * from './core/anchor.js';
export type * from './core/defined-names.js';
export type * from './utils/data/cell-matrix.js';
export type * from './core/image.js';
export type * from './core/conditional-formatting.js';
export type * from './formats/xlsx/xlsx.js';
export type * from './formats/csv/csv.js';
export type * from './streaming/workbook-writer.js';
export type * from './streaming/workbook-reader.js';
export type * from './streaming/worksheet-reader.js';

const ExcelJS = {
  Workbook,
  Worksheet,
  Row,
  Column,
  Cell,
  Range,
  Table,
  ModelContainer,
  stream: {
    xlsx: {
      WorkbookWriter,
      WorkbookReader,
    },
  },
  ValueType,
  FormulaType,
  RelationshipType,
  DocumentType,
  ReadingOrder,
  PaperSize,
  ErrorValue,
};

export default ExcelJS;

// Lets CommonJS consumers keep using `const ExcelJS = require('exceljs')` exactly as they did
// before (Node's require(esm) returns this value instead of the module namespace object).
export { ExcelJS as 'module.exports' };
