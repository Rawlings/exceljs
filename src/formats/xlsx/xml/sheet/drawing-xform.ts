import BaseXform from '../base-xform.js';
import type XmlStream from '../../../../utils/stream/xml-stream.js';
import type { SaxNode } from '../base-xform.js';

export interface DrawingModel {
  rId: string;
}

class DrawingXform extends BaseXform {
  override get tag() {
    return 'drawing';
  }

  override render(xmlStream: XmlStream, model: DrawingModel | undefined) {
    if (model) {
      xmlStream.leafNode(this.tag, { 'r:id': model.rId });
    }
  }

  override parseOpen(node: SaxNode) {
    switch (node.name) {
      case this.tag:
        this.model = {
          rId: (node.attributes as Record<string, string>)['r:id'],
        };
        return true;
      default:
        return false;
    }
  }

  override parseText() {}

  override parseClose() {
    return false;
  }
}

export default DrawingXform;
