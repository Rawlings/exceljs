import BaseXform from '../base-xform.js';
import type XmlStream from '../../../../utils/stream/xml-stream.js';
import type { SaxNode } from '../base-xform.js';
import type { VmlShapeModel } from './vml-shape-xform.js';

class VmlTextboxXform extends BaseXform {
  override get tag() {
    return 'v:textbox';
  }

  conversionUnit(value: number, multiple: number, unit: string) {
    // NB: only the multiplier is rounded (not the product), so 0.25 * 10 serialises as "2.5mm"
    return `${parseFloat(String(value)) * Number(multiple.toFixed(2))}${unit}`;
  }

  reverseConversionUnit(inset: string) {
    return (inset || '').split(',').map((margin) => {
      return Number(parseFloat(this.conversionUnit(parseFloat(margin), 0.1, '')).toFixed(2));
    });
  }

  override render(xmlStream: XmlStream, model: VmlShapeModel) {
    const attributes: { style: string; inset?: string | number[] } = {
      style: 'mso-direction-alt:auto',
    };
    if (model?.note) {
      let { inset } = model.note?.margins ?? {};
      if (Array.isArray(inset)) {
        inset = inset
          .map((margin) => {
            return this.conversionUnit(margin, 10, 'mm');
          })
          .join(',');
      }
      if (inset) {
        attributes.inset = inset;
      }
    }
    xmlStream.openNode('v:textbox', attributes);
    xmlStream.leafNode('div', { style: 'text-align:left' });
    xmlStream.closeNode();
  }

  override parseOpen(node: SaxNode): boolean {
    switch (node.name) {
      case this.tag:
        this.model = {
          inset: this.reverseConversionUnit((node.attributes as Record<string, string>).inset),
        };
        return true;
      default:
        return true;
    }
  }

  override parseText() {}

  override parseClose(name: string): boolean {
    switch (name) {
      case this.tag:
        return false;
      default:
        return true;
    }
  }
}

export default VmlTextboxXform;
