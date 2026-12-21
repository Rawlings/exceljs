import { describe, it, expect } from 'vitest';
import ExcelJS, {
  DocumentType,
  ErrorValue,
  FormulaType,
  ReadingOrder,
  RelationshipType,
  ValueType,
} from '../../../src/index';

// The original library exported plain `{ Name: value }` objects. TypeScript's numeric enums add
// reverse mappings, which would change Object.keys/values/entries for consumers.
describe('enum runtime shape', () => {
  it('ValueType is a plain name -> value object', () => {
    expect({ ...ValueType }).toEqual({
      Null: 0,
      Merge: 1,
      Number: 2,
      String: 3,
      Date: 4,
      Hyperlink: 5,
      Formula: 6,
      SharedString: 7,
      RichText: 8,
      Boolean: 9,
      Error: 10,
    });
    expect(Object.keys(ValueType)).toHaveLength(11);
  });

  it('other numeric enums have no reverse mappings', () => {
    expect({ ...FormulaType }).toEqual({ None: 0, Master: 1, Shared: 2 });
    expect({ ...DocumentType }).toEqual({ Xlsx: 1 });
    expect({ ...ReadingOrder }).toEqual({ LeftToRight: 1, RightToLeft: 2 });
    expect(Object.keys(RelationshipType)).toEqual([
      'None',
      'OfficeDocument',
      'Worksheet',
      'CalcChain',
      'SharedStrings',
      'Styles',
      'Theme',
      'Hyperlink',
    ]);
  });

  it('exposes the same enum objects on the default export without a stray default key', () => {
    expect(ExcelJS.ValueType).toBe(ValueType);
    expect(ExcelJS.ErrorValue).toBe(ErrorValue);
    expect('default' in ExcelJS).toBe(false);
  });
});
