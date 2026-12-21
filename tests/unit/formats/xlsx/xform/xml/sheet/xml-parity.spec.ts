// Byte-exact / model-exact regressions against the output of the original
// (JavaScript) exceljs v4.4.0 xforms. The generic xform helper used by the
// sibling specs sorts attributes before comparing, so attribute order and
// falsy-value handling are pinned here instead.
import { PassThrough } from 'node:stream';
import parseSax from '../../../../../../../src/utils/helpers/parse-sax';
import CellXform from '../../../../../../../src/formats/xlsx/xml/sheet/cell-xform';
import ColXform from '../../../../../../../src/formats/xlsx/xml/sheet/col-xform';
import HeaderFooterXform from '../../../../../../../src/formats/xlsx/xml/sheet/header-footer-xform';
import PageSetupXform from '../../../../../../../src/formats/xlsx/xml/sheet/page-setup-xform';
import RowXform from '../../../../../../../src/formats/xlsx/xml/sheet/row-xform';
import SheetFormatPropertiesXform from '../../../../../../../src/formats/xlsx/xml/sheet/sheet-format-properties-xform';
import SheetPropertiesXform from '../../../../../../../src/formats/xlsx/xml/sheet/sheet-properties-xform';
import SheetProtectionXform from '../../../../../../../src/formats/xlsx/xml/sheet/sheet-protection-xform';
import SheetViewXform from '../../../../../../../src/formats/xlsx/xml/sheet/sheet-view-xform';
import WorksheetXform from '../../../../../../../src/formats/xlsx/xml/sheet/worksheet-xform';

async function parse<T extends { parse(parser: unknown): Promise<unknown> }>(
  xform: T,
  xml: string,
) {
  const stream = new PassThrough();
  stream.end(xml);
  return xform.parse(parseSax(stream));
}

describe('sheet xform parity with exceljs 4.4.0', () => {
  describe('attribute order', () => {
    it('ColXform writes customWidth last', () => {
      const model = {
        min: 1,
        max: 2,
        width: 10,
        styleId: 3,
        hidden: true,
        bestFit: true,
        outlineLevel: 2,
        collapsed: true,
      };
      expect(new ColXform().toXml(model)).toBe(
        '<col min="1" max="2" width="10" style="3" hidden="1" bestFit="1" outlineLevel="2" collapsed="1" customWidth="1"/>',
      );
    });

    it('RowXform writes x14ac:dyDescent before outlineLevel/collapsed', () => {
      const model = {
        number: 1,
        cells: [],
        height: 20,
        hidden: true,
        min: 1,
        max: 5,
        styleId: 2,
        outlineLevel: 1,
        collapsed: true,
      };
      expect(new RowXform().toXml(model)).toBe(
        '<row r="1" ht="20" customHeight="1" hidden="1" spans="1:5" s="2" customFormat="1" x14ac:dyDescent="0.25" outlineLevel="1" collapsed="1"/>',
      );
    });

    it('SheetFormatPropertiesXform writes defaultColWidth and customHeight last', () => {
      const xform = new SheetFormatPropertiesXform();
      expect(
        xform.toXml({
          defaultRowHeight: 20,
          defaultColWidth: 12,
          outlineLevelRow: 2,
          outlineLevelCol: 1,
          dyDescent: 0.25,
        }),
      ).toBe(
        '<sheetFormatPr defaultRowHeight="20" outlineLevelRow="2" outlineLevelCol="1" x14ac:dyDescent="0.25" defaultColWidth="12" customHeight="1"/>',
      );
      // a falsy defaultColWidth is not written
      expect(xform.toXml({ defaultRowHeight: 20, defaultColWidth: 0 })).toBe(
        '<sheetFormatPr defaultRowHeight="20" customHeight="1"/>',
      );
    });

    it('SheetProtectionXform writes password hash attributes after the permission flags', () => {
      const model = {
        sheet: true,
        algorithmName: 'SHA-512',
        hashValue: 'h',
        saltValue: 's',
        spinCount: 10,
        objects: false,
        scenarios: false,
        selectLockedCells: false,
        formatCells: true,
        sort: true,
      };
      expect(new SheetProtectionXform().toXml(model)).toBe(
        '<sheetProtection sheet="1" selectLockedCells="1" formatCells="0" sort="0" algorithmName="SHA-512" hashValue="h" saltValue="s" spinCount="10" objects="1" scenarios="1"/>',
      );
    });

    it('SheetViewXform writes showRowColHeaders before showGridLines', () => {
      const model = {
        state: 'normal',
        workbookViewId: Number.NaN,
        showRuler: false,
        showGridLines: false,
        showRowColHeaders: false,
        rightToLeft: true,
        tabSelected: true,
        zoomScale: 150,
        zoomScaleNormal: 90,
        style: 'pageLayout',
      };
      expect(new SheetViewXform().toXml(model)).toBe(
        '<sheetView workbookViewId="0" rightToLeft="1" tabSelected="1" showRuler="0" showRowColHeaders="0" showGridLines="0" zoomScale="150" zoomScaleNormal="90" view="pageLayout"/>',
      );
    });

    it('PageSetupXform writes attributes in the original order', () => {
      const model = {
        paperSize: 9,
        orientation: 'landscape',
        horizontalDpi: 1,
        verticalDpi: 2,
        pageOrder: 'overThenDown',
        blackAndWhite: true,
        draft: true,
        cellComments: 'atEnd',
        errors: 'NA',
        scale: 50,
        fitToWidth: 0,
        fitToHeight: 0,
        firstPageNumber: 3,
        usePrinterDefaults: true,
        copies: 2,
      };
      expect(new PageSetupXform().toXml(model)).toBe(
        '<pageSetup paperSize="9" orientation="landscape" horizontalDpi="1" verticalDpi="2" pageOrder="overThenDown" blackAndWhite="1" draft="1" cellComments="atEnd" errors="NA" scale="50" fitToWidth="0" fitToHeight="0" firstPageNumber="3" useFirstPageNumber="1" usePrinterDefaults="1" copies="2"/>',
      );
    });

    it('WorksheetXform writes rowBreaks after headerFooter', () => {
      const model = {
        dimensions: 'A1',
        pageSetup: {
          paperSize: 9,
          showGridLines: true,
          margins: { left: 1, right: 1, top: 1, bottom: 1, header: 1, footer: 1 },
        },
        headerFooter: { oddHeader: 'x' },
        rowBreaks: [{ id: 1, max: 16383, man: 1 }],
        drawing: { rId: 'rId1' },
        rows: [],
        conditionalFormattings: [],
        views: [{ state: 'normal', workbookViewId: 0 }],
      };
      expect(new WorksheetXform().toXml(model)).toBe(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" mc:Ignorable="x14ac" xmlns:x14ac="http://schemas.microsoft.com/office/spreadsheetml/2009/9/ac"><dimension ref="A1"/><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetData/><printOptions gridLines="1"/><pageMargins left="1" right="1" top="1" bottom="1" header="1" footer="1"/><pageSetup paperSize="9"/><headerFooter><oddHeader>x</oddHeader></headerFooter><rowBreaks count="1" manualBreakCount="1"><brk id="1" max="16383" man="1"/></rowBreaks><drawing r:id="rId1"/></worksheet>',
      );
    });
  });

  describe('falsy value handling', () => {
    it('SheetViewXform frozen panes ignore a zero split', () => {
      const xform = new SheetViewXform();
      expect(xform.toXml({ state: 'frozen', xSplit: 0, ySplit: 0 })).toBe(
        '<sheetView workbookViewId="0"><pane topLeftCell="A1" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/></sheetView>',
      );
      expect(xform.toXml({ state: 'frozen', xSplit: 2, ySplit: 0, activeCell: 'C1' })).toBe(
        '<sheetView workbookViewId="0"><pane xSplit="2" topLeftCell="C1" activePane="topRight" state="frozen"/><selection pane="topRight" activeCell="C1" sqref="C1"/></sheetView>',
      );
      expect(
        xform.toXml({ state: 'frozen', xSplit: 1, ySplit: 3, topLeftCell: '', activeCell: 'B4' }),
      ).toBe(
        '<sheetView workbookViewId="0"><pane xSplit="1" ySplit="3" topLeftCell="B4" activePane="bottomRight" state="frozen"/><selection pane="bottomRight" activeCell="B4" sqref="B4"/></sheetView>',
      );
      expect(
        xform.toXml({
          state: 'split',
          xSplit: 0,
          ySplit: 20,
          topLeftCell: 'A5',
          activePane: 'topLeft',
        }),
      ).toBe(
        '<sheetView workbookViewId="0"><pane ySplit="20" topLeftCell="A5"/><selection/></sheetView>',
      );
    });

    it('SheetPropertiesXform renders nothing when no child renders', () => {
      const xform = new SheetPropertiesXform();
      expect(xform.toXml({ pageSetup: { fitToPage: false } })).toBe('');
      expect(xform.toXml({ outlineProperties: {} })).toBe('');
      expect(
        xform.toXml({
          tabColor: { argb: 'FF0000FF' },
          pageSetup: { fitToPage: true },
          outlineProperties: { summaryBelow: false },
        }),
      ).toBe(
        '<sheetPr><tabColor rgb="FF0000FF"/><pageSetUpPr fitToPage="1"/><outlinePr summaryBelow="0"/></sheetPr>',
      );
    });
  });

  describe('parsing', () => {
    it('HeaderFooterXform does not decode entities twice', async () => {
      const model = await parse(
        new HeaderFooterXform(),
        '<headerFooter><oddHeader>a &amp;amp; b</oddHeader></headerFooter>',
      );
      expect(model).toEqual({ oddHeader: 'a &amp; b' });
    });

    it('CellXform ignores style id 0 when reconciling', async () => {
      const xform = new CellXform();
      const model = (await parse(xform, '<c r="A1" s="0"><v>1</v></c>')) as Record<string, unknown>;
      xform.reconcile(model, {
        styles: { getStyleModel: () => ({ numFmt: 'General' }) },
        hyperlinkMap: {},
        formulae: {},
      });
      expect(model).toEqual({ address: 'A1', type: 2, value: 1 });
      expect(Object.keys(model).toSorted()).toEqual(['address', 'styleId', 'type', 'value']);
    });

    it('RowXform ignores style id 0 when reconciling', async () => {
      const xform = new RowXform();
      const model = (await parse(xform, '<row r="1" s="0"/>')) as Record<string, unknown>;
      xform.reconcile(
        model as never,
        {
          styles: { getStyleModel: () => ({ numFmt: 'General' }) },
          hyperlinkMap: {},
          formulae: {},
        } as never,
      );
      expect(model.style).toEqual({});
      expect(model.styleId).toBeUndefined();
    });
  });
});
