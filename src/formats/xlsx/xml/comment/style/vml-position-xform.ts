import BaseXform from '../../base-xform.js';
import type XmlStream from '../../../../../utils/stream/xml-stream.js';
import type { SaxNode } from '../../base-xform.js';

class VmlPositionXform extends BaseXform {
  private _tag: string | undefined;

  constructor(model: { tag: string } | undefined) {
    super();
    this._tag = model?.tag;
  }

  override get tag() {
    return this._tag;
  }

  override render(xmlStream: XmlStream, model: unknown, type: unknown[]) {
    if (model === type[2]) {
      xmlStream.leafNode(this.tag as string);
    } else if (this.tag === 'x:SizeWithCells' && model === type[1]) {
      xmlStream.leafNode(this.tag);
    }
  }

  override parseOpen(node: SaxNode): boolean {
    switch (node.name) {
      case this.tag:
        this.model = {};
        this.model[this.tag as string] = true;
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

export default VmlPositionXform;
