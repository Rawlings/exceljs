import BaseXform from '../../base-xform.js';
import type XmlStream from '../../../../../utils/stream/xml-stream.js';

class SqrefExtXform extends BaseXform {
  override get tag() {
    return 'xm:sqref';
  }

  override render(xmlStream: XmlStream, model: string) {
    xmlStream.leafNode(this.tag, undefined, model);
  }

  override parseOpen() {
    this.model = '';
  }

  override parseText(text: string) {
    this.model += text;
  }

  override parseClose(name: string) {
    return name !== this.tag;
  }
}

export default SqrefExtXform;
