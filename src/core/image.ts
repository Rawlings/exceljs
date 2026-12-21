import colCache from '../utils/data/col-cache.js';
import { Anchor } from './anchor.js';
import type { AnchorWorksheet, AnchorModel } from './anchor.js';

export interface Image {
  extension: 'jpeg' | 'png' | 'gif' | 'JPEG' | 'PNG' | 'GIF';
  base64?: string;
  filename?: string;
  buffer?: Buffer;
}

export type ImagePayload = Image;

export interface Media {
  type: string;
  name: string;
  extension: string;
  buffer: Buffer;
}

export interface ImageRange {
  tl: Anchor;
  br: Anchor;
}

export interface ImagePosition {
  tl: { col: number; row: number };
  ext: { width: number; height: number };
}

export interface ImageHyperlinkValue {
  hyperlink: string;
  tooltip?: string;
}

export type ImageType = 'background' | 'image';

export interface ImageRangeInput {
  tl: Anchor | AnchorModel | string | { col?: number; row?: number };
  br?: Anchor | AnchorModel | { col?: number; row?: number };
  ext?: { width: number; height: number };
  editAs?: string;
  hyperlinks?: Partial<ImageHyperlinkValue>;
}

export interface ImageRangeInternal {
  tl: Anchor;
  br?: Anchor;
  ext?: { width: number; height: number };
  editAs?: string;
  hyperlinks?: Partial<ImageHyperlinkValue>;
}

export interface ImageModel {
  type: ImageType;
  imageId: number;
  range?: string | ImageRangeInput;
  hyperlinks?: Partial<ImageHyperlinkValue>;
}

export class WorksheetImage {
  worksheet: AnchorWorksheet | undefined;
  // assigned through the `model` setter (as in the original), hence `declare`
  declare type: ImageType | undefined;
  declare imageId: number;
  declare range: ImageRangeInternal | undefined;

  constructor(worksheet: AnchorWorksheet | undefined, model: ImageModel) {
    this.worksheet = worksheet;
    this.model = model;
  }

  get model() {
    switch (this.type) {
      case 'background':
        return {
          type: this.type,
          imageId: this.imageId,
        };
      case 'image': {
        const { range } = this;
        if (!range) {
          throw new Error('Invalid Image Type');
        }
        return {
          type: this.type,
          imageId: this.imageId,
          hyperlinks: range.hyperlinks,
          range: {
            tl: range.tl.model,
            br: range.br?.model,
            ext: range.ext,
            editAs: range.editAs,
          },
        };
      }
      default:
        throw new Error('Invalid Image Type');
    }
  }

  set model({ type, imageId, range, hyperlinks }: ImageModel) {
    this.type = type;
    this.imageId = imageId;

    if (type === 'image') {
      if (typeof range === 'string') {
        const decoded = colCache.decode(range);
        const left = 'top' in decoded ? decoded.left : decoded.col;
        const top = 'top' in decoded ? decoded.top : decoded.row;
        const right = 'top' in decoded ? decoded.right : decoded.col;
        const bottom = 'top' in decoded ? decoded.bottom : decoded.row;
        this.range = {
          tl: new Anchor(this.worksheet, { col: left, row: top }, -1),
          br: new Anchor(this.worksheet, { col: right, row: bottom }, 0),
          editAs: 'oneCell',
        };
      } else if (range) {
        this.range = {
          tl: new Anchor(this.worksheet, range.tl, 0),
          br: range.br && new Anchor(this.worksheet, range.br, 0),
          ext: range.ext,
          editAs: range.editAs,
          hyperlinks: hyperlinks || range.hyperlinks,
        };
      }
    }
  }
}

export default WorksheetImage;
