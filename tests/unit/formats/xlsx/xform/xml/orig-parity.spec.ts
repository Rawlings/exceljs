import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';

import parseSax from '../../../../../../src/utils/helpers/parse-sax';
import type BaseXform from '../../../../../../src/formats/xlsx/xml/base-xform';
import DateXform from '../../../../../../src/formats/xlsx/xml/simple/date-xform';
import DefinedNameXform from '../../../../../../src/formats/xlsx/xml/book/defined-name-xform';
import WorkbookViewXform from '../../../../../../src/formats/xlsx/xml/book/workbook-view-xform';
import WorkbookXform from '../../../../../../src/formats/xlsx/xml/book/workbook-xform';
import PhoneticTextXform from '../../../../../../src/formats/xlsx/xml/strings/phonetic-text-xform';
import ColorXform from '../../../../../../src/formats/xlsx/xml/style/color-xform';
import FillXform from '../../../../../../src/formats/xlsx/xml/style/fill-xform';
import NumFmtXform from '../../../../../../src/formats/xlsx/xml/style/numfmt-xform';
import StyleXform from '../../../../../../src/formats/xlsx/xml/style/style-xform';
import UnderlineXform from '../../../../../../src/formats/xlsx/xml/style/underline-xform';

// Expectations below were recorded from the original exceljs 4.4.0 implementation
// (byte-for-byte XML, including attribute order and falsy-value handling).

async function parse(xform: BaseXform, xml: string) {
  const stream = new PassThrough();
  stream.end(xml);
  return xform.parse(parseSax(stream));
}

describe('exceljs 4.4.0 parity - xml serialisation', () => {
  it('WorkbookViewXform keeps the original attribute order', () => {
    const xform = new WorkbookViewXform();
    expect(
      xform.toXml({
        x: 1,
        y: 2,
        width: 3,
        height: 4,
        firstSheet: 1,
        activeTab: 2,
        visibility: 'hidden',
      }),
    ).toBe(
      '<workbookView xWindow="1" yWindow="2" windowWidth="3" windowHeight="4" firstSheet="1" activeTab="2" visibility="hidden"/>',
    );
  });

  it('WorkbookViewXform falls back to defaults for every falsy size value', () => {
    const xform = new WorkbookViewXform();
    expect(
      xform.toXml({ x: Number.NaN, y: null, width: 0, height: '', activeTab: 0 } as never),
    ).toBe(
      '<workbookView xWindow="0" yWindow="0" windowWidth="12000" windowHeight="24000" activeTab="0"/>',
    );
  });

  it('DateXform renders an element for any truthy model, even when it cannot be formatted', () => {
    expect(new DateXform({ tag: 'd', attr: 'v' }).toXml('2020-01-01')).toBe('<d v=""/>');
    expect(new DateXform({ tag: 'd' }).toXml(new Date(Number.NaN))).toBe('<d></d>');
    expect(new DateXform({ tag: 'd', attr: 'v' }).toXml(0)).toBe('');
  });

  it('PhoneticTextXform renders NaN offsets as 0', () => {
    expect(new PhoneticTextXform().toXml({ sb: Number.NaN, eb: Number.NaN, text: 'x' })).toBe(
      '<rPh sb="0" eb="0"><t>x</t></rPh>',
    );
  });

  it('StyleXform renders NaN ids (from partial xf elements) as 0', () => {
    expect(
      new StyleXform({ xfId: true }).toXml({
        numFmtId: Number.NaN,
        fontId: Number.NaN,
        fillId: Number.NaN,
        borderId: Number.NaN,
        xfId: Number.NaN,
      }),
    ).toBe('<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>');
  });

  it('UnderlineXform falls back to its constructor model for any falsy argument', () => {
    expect(new UnderlineXform(true).toXml(false as never)).toBe('<u/>');
  });

  it('ColorXform falls back to the "color" tag for an empty name', () => {
    expect(new ColorXform('').toXml({ argb: 'FF0000FF' })).toBe('<color rgb="FF0000FF"/>');
  });
});

describe('exceljs 4.4.0 parity - xml parsing', () => {
  it('DateXform parses empty content to an invalid date', async () => {
    const fromAttr = (await parse(new DateXform({ tag: 'd', attr: 'v' }), '<d v=""/>')) as Date;
    expect(fromAttr).toBeInstanceOf(Date);
    expect(Number.isNaN(fromAttr.getTime())).toBe(true);

    const fromText = (await parse(new DateXform({ tag: 'd' }), '<d></d>')) as Date;
    expect(fromText).toBeInstanceOf(Date);
    expect(Number.isNaN(fromText.getTime())).toBe(true);
  });

  it('GradientFill models list type last, as the original did', async () => {
    const model = await parse(
      new FillXform(),
      '<fill><gradientFill degree="90"><stop position="0"><color rgb="FF000000"/></stop></gradientFill></fill>',
    );
    expect(Object.keys(model)).toEqual(['stops', 'gradient', 'degree', 'type']);
  });

  it('NumFmtXform does not decode entities a second time', async () => {
    expect(
      await parse(new NumFmtXform(), '<numFmt numFmtId="168" formatCode="&amp;quot;"/>'),
    ).toEqual({ id: 168, formatCode: '&quot;' });
  });

  it('DefinedNameXform drops items that are not cell ranges', async () => {
    expect(
      await parse(
        new DefinedNameXform(),
        '<definedName name="n">SUM(A:B),Sheet1!$A$1:$B$2</definedName>',
      ),
    ).toEqual({ name: 'n', ranges: ['Sheet1!$A$1:$B$2'] });
  });
});

describe('exceljs 4.4.0 parity - workbook reconcile', () => {
  it('only recognises print titles written with absolute ($) references', () => {
    const worksheet: Record<string, unknown> = {};
    const model = {
      sheets: [{ name: 'A', id: 5, rId: 'rId1' }],
      workbookRels: [{ Id: 'rId1', Target: 'worksheets/sheet1.xml' }],
      worksheetHash: { 'xl/worksheets/sheet1.xml': worksheet },
      definedNames: [
        { name: '_xlnm.Print_Titles', localSheetId: 0, ranges: ["'A'!A:B", "'A'!1:2"] },
      ],
      media: [],
    };
    new WorkbookXform().reconcile(model as never);
    expect(worksheet.pageSetup).toEqual({});
    expect(model.definedNames).toEqual([]);

    const absolute = {
      ...model,
      worksheetHash: { 'xl/worksheets/sheet1.xml': {} as Record<string, unknown> },
      definedNames: [
        { name: '_xlnm.Print_Titles', localSheetId: 0, ranges: ["'A'!$C:$D", "'A'!$3:$4"] },
      ],
    };
    new WorkbookXform().reconcile(absolute as never);
    expect(absolute.worksheetHash['xl/worksheets/sheet1.xml'].pageSetup).toEqual({
      printTitlesRow: '3:4',
      printTitlesColumn: 'C:D',
    });
  });
});
