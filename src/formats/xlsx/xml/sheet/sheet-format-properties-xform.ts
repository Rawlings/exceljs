import _ from '../../../../utils/helpers/under-dash.js';
import BaseXform from '../base-xform.js';
import type XmlStream from '../../../../utils/stream/xml-stream.js';
import type { SaxNode } from '../base-xform.js';

export interface SheetFormatPropertiesModel {
  defaultRowHeight?: number;
  defaultColWidth?: number;
  outlineLevelRow?: number;
  outlineLevelCol?: number;
  dyDescent?: number;
}

class SheetFormatPropertiesXform extends BaseXform {
  override get tag() {
    return 'sheetFormatPr';
  }

  override render(xmlStream: XmlStream, model: SheetFormatPropertiesModel | undefined) {
    if (model) {
      const attributes: Record<string, unknown> = {
        defaultRowHeight: model.defaultRowHeight,
        outlineLevelRow: model.outlineLevelRow,
        outlineLevelCol: model.outlineLevelCol,
        'x14ac:dyDescent': model.dyDescent,
      };
      if (model.defaultColWidth) {
        attributes.defaultColWidth = model.defaultColWidth;
      }

      // default value for 'defaultRowHeight' is 15, this should not be 'custom'
      if (!model.defaultRowHeight || model.defaultRowHeight !== 15) {
        attributes.customHeight = '1';
      }

      if (_.some(attributes, (value) => value !== undefined)) {
        xmlStream.leafNode('sheetFormatPr', attributes);
      }
    }
  }

  override parseOpen(node: SaxNode) {
    if (node.name === 'sheetFormatPr') {
      const attrs = node.attributes as Record<string, string>;
      const model: SheetFormatPropertiesModel = {
        defaultRowHeight: parseFloat(attrs.defaultRowHeight || '0'),
        dyDescent: parseFloat(attrs['x14ac:dyDescent'] || '0'),
        outlineLevelRow: parseInt(attrs.outlineLevelRow || '0', 10),
        outlineLevelCol: parseInt(attrs.outlineLevelCol || '0', 10),
      };
      if (attrs.defaultColWidth) {
        model.defaultColWidth = parseFloat(attrs.defaultColWidth);
      }
      this.model = model;
      return true;
    }
    return false;
  }

  override parseText() {}

  override parseClose() {
    return false;
  }
}

export default SheetFormatPropertiesXform;
