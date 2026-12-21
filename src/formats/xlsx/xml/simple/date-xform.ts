import BaseXform from '../base-xform.js';
import type XmlStream from '../../../../utils/stream/xml-stream.js';
import type { SaxNode } from '../base-xform.js';

export interface DateXformOptions {
  tag?: string;
  attr?: string;
  attrs?: Record<string, unknown>;
  format?: (dt: unknown) => string;
  parse?: (str: string) => unknown;
}

class DateXform extends BaseXform {
  _tag: string | undefined;
  attr: string | undefined;
  attrs: Record<string, unknown> | undefined;
  _format: (dt: unknown) => string;
  _parse: (str: string) => unknown;
  text: string[] = [];

  override get tag() {
    return this._tag;
  }

  override set tag(val: string | undefined) {
    this._tag = val;
  }

  constructor(options?: DateXformOptions) {
    super();
    options = options ?? {};

    this.tag = options.tag;
    this.attr = options.attr;
    this.attrs = options.attrs;
    this._format =
      options.format ??
      function (dt: unknown) {
        try {
          if (Number.isNaN((dt as Date).getTime())) return '';
          return (dt as Date).toISOString();
        } catch {
          return '';
        }
      };
    this._parse =
      options.parse ??
      function (str: string) {
        return new Date(str);
      };
  }

  override render(xmlStream: XmlStream, model: unknown) {
    if (model) {
      xmlStream.openNode(this.tag as string);
      if (this.attrs) {
        xmlStream.addAttributes(this.attrs);
      }
      if (this.attr) {
        xmlStream.addAttribute(this.attr, this._format(model));
      } else {
        xmlStream.writeText(this._format(model));
      }
      xmlStream.closeNode();
    }
  }

  override parseOpen(node: SaxNode) {
    if (node.name === this.tag) {
      if (this.attr) {
        this.model = this._parse((node.attributes as Record<string, string>)[this.attr]);
      } else {
        this.text = [];
      }
    }
  }

  override parseText(text: string) {
    if (!this.attr) {
      this.text.push(text);
    }
  }

  override parseClose() {
    if (!this.attr) {
      this.model = this._parse(this.text.join(''));
    }
    return false;
  }
}

export default DateXform;
