import BaseXform from '../base-xform.js';
import type XmlStream from '../../../../utils/stream/xml-stream.js';
import type { SaxNode } from '../base-xform.js';

export interface TableColumnModel {
  id?: number;
  name: string;
  totalsRowLabel?: string;
  totalsRowFunction?: string;
  dxfId?: string;
  filterButton?: boolean;
  style?: unknown;
}

class TableColumnXform extends BaseXform {
  override get tag() {
    return 'tableColumn';
  }

  override prepare(model: TableColumnModel, options: { index: number }) {
    model.id = options.index + 1;
  }

  override render(xmlStream: XmlStream, model: TableColumnModel) {
    xmlStream.leafNode(this.tag, {
      id: (model.id as number).toString(),
      name: model.name,
      totalsRowLabel: model.totalsRowLabel,
      totalsRowFunction: model.totalsRowFunction,
      dxfId: model.dxfId,
    });
    return true;
  }

  override parseOpen(node: SaxNode) {
    if (node.name === this.tag) {
      const attrs = node.attributes as Record<string, string>;
      this.model = {
        name: attrs.name,
        totalsRowLabel: attrs.totalsRowLabel,
        totalsRowFunction: attrs.totalsRowFunction,
        dxfId: attrs.dxfId,
      };
      return true;
    }
    return false;
  }

  override parseText() {}

  override parseClose() {
    return false;
  }
}

export default TableColumnXform;
