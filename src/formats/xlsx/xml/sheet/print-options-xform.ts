import _ from '../../../../utils/helpers/under-dash.js';
import BaseXform from '../base-xform.js';
import type XmlStream from '../../../../utils/stream/xml-stream.js';
import type { SaxNode } from '../base-xform.js';

export interface PrintOptionsModel {
  showRowColHeaders?: boolean;
  showGridLines?: boolean;
  horizontalCentered?: boolean;
  verticalCentered?: boolean;
}

function booleanToXml(model: unknown) {
  return model ? '1' : undefined;
}

class PrintOptionsXform extends BaseXform {
  override get tag() {
    return 'printOptions';
  }

  override render(xmlStream: XmlStream, model: PrintOptionsModel | undefined) {
    if (model) {
      const attributes = {
        headings: booleanToXml(model.showRowColHeaders),
        gridLines: booleanToXml(model.showGridLines),
        horizontalCentered: booleanToXml(model.horizontalCentered),
        verticalCentered: booleanToXml(model.verticalCentered),
      };
      if (_.some(attributes, (value) => value !== undefined)) {
        xmlStream.leafNode(this.tag, attributes);
      }
    }
  }

  override parseOpen(node: SaxNode) {
    switch (node.name) {
      case this.tag: {
        const attrs = node.attributes as Record<string, string>;
        this.model = {
          showRowColHeaders: attrs.headings === '1',
          showGridLines: attrs.gridLines === '1',
          horizontalCentered: attrs.horizontalCentered === '1',
          verticalCentered: attrs.verticalCentered === '1',
        };
        return true;
      }
      default:
        return false;
    }
  }

  override parseText() {}

  override parseClose() {
    return false;
  }
}

export default PrintOptionsXform;
