import BaseXform from '../base-xform.js';
import type XmlStream from '../../../../utils/stream/xml-stream.js';
import type { SaxNode } from '../base-xform.js';

export interface CustomFilterModel {
  val: string;
  operator: string;
}

class CustomFilterXform extends BaseXform {
  override get tag() {
    return 'customFilter';
  }

  override render(xmlStream: XmlStream, model: CustomFilterModel) {
    xmlStream.leafNode(this.tag, {
      val: model.val,
      operator: model.operator,
    });
  }

  override parseOpen(node: SaxNode) {
    if (node.name === this.tag) {
      const attrs = node.attributes as Record<string, string>;
      this.model = {
        val: attrs.val,
        operator: attrs.operator,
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

export default CustomFilterXform;
