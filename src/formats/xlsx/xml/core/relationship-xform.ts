import BaseXform from '../base-xform.js';
import type XmlStream from '../../../../utils/stream/xml-stream.js';
import type { SaxNode } from '../base-xform.js';

export interface RelationshipModel {
  Id?: string;
  Type: string;
  Target: string;
  TargetMode?: string;
  [key: string]: unknown;
}

class RelationshipXform extends BaseXform {
  override render(xmlStream: XmlStream, model: RelationshipModel) {
    xmlStream.leafNode('Relationship', model);
  }

  override parseOpen(node: SaxNode) {
    switch (node.name) {
      case 'Relationship':
        this.model = node.attributes;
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

export default RelationshipXform;
