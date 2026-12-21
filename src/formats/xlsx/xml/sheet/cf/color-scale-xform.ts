import CompositeXform from '../../composite-xform.js';

import ColorXform, { type ColorModel } from '../../style/color-xform.js';
import CfvoXform, { type CfvoModel } from './cfvo-xform.js';
import type XmlStream from '../../../../../utils/stream/xml-stream.js';
import type { SaxNode } from '../../base-xform.js';

export interface ColorScaleModel {
  cfvo: CfvoModel[];
  color: ColorModel[];
}

class ColorScaleXform extends CompositeXform {
  cfvoXform: CfvoXform;
  colorXform: ColorXform;

  constructor() {
    super();

    this.map = {
      cfvo: (this.cfvoXform = new CfvoXform()),
      color: (this.colorXform = new ColorXform()),
    };
  }

  override get tag() {
    return 'colorScale';
  }

  override render(xmlStream: XmlStream, model: ColorScaleModel) {
    xmlStream.openNode(this.tag);

    model.cfvo.forEach((cfvo) => {
      this.cfvoXform.render(xmlStream, cfvo);
    });
    model.color.forEach((color) => {
      this.colorXform.render(xmlStream, color);
    });

    xmlStream.closeNode();
  }

  override createNewModel(_node?: SaxNode): ColorScaleModel {
    return {
      cfvo: [],
      color: [],
    };
  }

  override onParserClose(name: string, parser: { model: unknown }) {
    this.model[name].push(parser.model);
  }
}

export default ColorScaleXform;
