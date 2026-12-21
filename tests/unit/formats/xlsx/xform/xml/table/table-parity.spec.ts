import { describe, expect, it } from 'vitest';

import parseSax from '../../../../../../../src/utils/helpers/parse-sax';
import CustomFilterXform from '../../../../../../../src/formats/xlsx/xml/table/custom-filter-xform';
import TableColumnXform from '../../../../../../../src/formats/xlsx/xml/table/table-column-xform';
import TableStyleInfoXform from '../../../../../../../src/formats/xlsx/xml/table/table-style-info-xform';
import TableXform from '../../../../../../../src/formats/xlsx/xml/table/table-xform';
import type { TableModel } from '../../../../../../../src/formats/xlsx/xml/table/table-xform';

// Expected strings below were captured from exceljs@4.4.0 (byte-for-byte parity).

const styleInfo = {
  showFirstColumn: false,
  showLastColumn: false,
  showRowStripes: false,
  showColumnStripes: false,
};

function tableModel(overrides: Partial<TableModel>): TableModel {
  return {
    id: 1,
    name: 'T',
    tableRef: 'A1:B3',
    autoFilterRef: 'A1:B2',
    headerRow: true,
    totalsRow: false,
    style: { theme: 'S', ...styleInfo },
    columns: [{ id: 1, name: 'a', filterButton: true }],
    ...overrides,
  };
}

describe('table xforms (reference parity)', () => {
  it('renders customFilter attributes in the reference order', () => {
    expect(new CustomFilterXform().toXml({ val: '1', operator: 'equal' })).toBe(
      '<customFilter val="1" operator="equal"/>',
    );
  });

  it('keeps all table column keys when parsing, even if the attributes are absent', async () => {
    const model = await new TableColumnXform().parse(parseSax('<tableColumn id="1" name="a"/>'));
    expect(model).toStrictEqual({
      name: 'a',
      totalsRowLabel: undefined,
      totalsRowFunction: undefined,
      dxfId: undefined,
    });
  });

  it('falls back to the table name for an empty displayName', () => {
    const xml = new TableXform().toXml(tableModel({ displayName: '' }));
    expect(xml).toContain(' name="T" displayName="T" ref="A1:B3"');
  });

  it.each([null, ''])('omits the style name for theme %j', (theme) => {
    const xml = new TableStyleInfoXform().toXml({ theme, ...styleInfo });
    expect(xml).toBe(
      '<tableStyleInfo showFirstColumn="0" showLastColumn="0" showRowStripes="0" showColumnStripes="0"/>',
    );
  });
});
