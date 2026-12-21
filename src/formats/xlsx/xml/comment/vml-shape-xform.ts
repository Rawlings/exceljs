import BaseXform from '../base-xform.js';
import VmlTextboxXform from './vml-textbox-xform.js';
import VmlClientDataXform from './vml-client-data-xform.js';
import type XmlStream from '../../../../utils/stream/xml-stream.js';
import type { SaxNode } from '../base-xform.js';

export interface VmlShapeModel {
  [key: string]: unknown;
  note?: {
    margins?: { insetmode?: unknown; inset?: number[] | string };
    protection?: { locked?: unknown; lockText?: unknown };
    editAs?: string;
  };
  margins?: { insetmode?: unknown; inset?: unknown };
  anchor?: unknown;
  editAs?: string;
  protection?: Record<string, unknown>;
  // set on the comment before rendering (see worksheet-xform.ts prepare())
  refAddress?: { row: number; col: number };
}

class VmlShapeXform extends BaseXform {
  static V_SHAPE_ATTRIBUTES: (model: VmlShapeModel, index: number) => Record<string, unknown>;

  override map: {
    'v:textbox': VmlTextboxXform;
    'x:ClientData': VmlClientDataXform;
  };

  constructor() {
    super();
    this.map = {
      'v:textbox': new VmlTextboxXform(),
      'x:ClientData': new VmlClientDataXform(),
    };
  }

  override get tag() {
    return 'v:shape';
  }

  override render(xmlStream: XmlStream, model: VmlShapeModel, index: number) {
    xmlStream.openNode('v:shape', VmlShapeXform.V_SHAPE_ATTRIBUTES(model, index));

    xmlStream.leafNode('v:fill', { color2: 'infoBackground [80]' });
    xmlStream.leafNode('v:shadow', { color: 'none [81]', obscured: 't' });
    xmlStream.leafNode('v:path', { 'o:connecttype': 'none' });
    this.map['v:textbox'].render(xmlStream, model);
    this.map['x:ClientData'].render(xmlStream, model);

    xmlStream.closeNode();
  }

  override parseOpen(node: SaxNode): boolean {
    if (this.parser) {
      this.parser.parseOpen(node);
      return true;
    }

    switch (node.name) {
      case this.tag:
        this.reset();
        this.model = {
          margins: {
            insetmode: (node.attributes as Record<string, string>)['o:insetmode'],
          },
          anchor: '',
          editAs: '',
          protection: {},
        };
        break;
      default:
        this.parser = this.map[node.name as keyof VmlShapeXform['map']];
        if (this.parser) {
          this.parser.parseOpen(node);
        }
        break;
    }
    return true;
  }

  override parseText(text: string) {
    if (this.parser) {
      this.parser.parseText(text);
    }
  }

  override parseClose(name: string): boolean {
    if (this.parser) {
      if (!this.parser.parseClose(name)) {
        this.parser = undefined;
      }
      return true;
    }
    switch (name) {
      case this.tag: {
        // NB: an absent child model is `null` (see BaseXform.reset) and is propagated as-is,
        // rather than turned into `undefined`, to keep the parsed model shape of the reference.
        const textbox = this.map['v:textbox'].model;
        const clientData = this.map['x:ClientData'].model;
        this.model.margins.inset = textbox && textbox.inset;
        this.model.protection = clientData && clientData.protection;
        this.model.anchor = clientData && clientData.anchor;
        this.model.editAs = clientData && clientData.editAs;
        return false;
      }
      default:
        return true;
    }
  }
}

VmlShapeXform.V_SHAPE_ATTRIBUTES = (model: VmlShapeModel, index: number) => ({
  id: `_x0000_s${1025 + index}`,
  type: '#_x0000_t202',
  style:
    'position:absolute; margin-left:105.3pt;margin-top:10.5pt;width:97.8pt;height:59.1pt;z-index:1;visibility:hidden',
  fillcolor: 'infoBackground [80]',
  strokecolor: 'none [81]',
  'o:insetmode': model.note?.margins && model.note.margins.insetmode,
});

export default VmlShapeXform;
