import { describe, expect, it } from 'vitest';

import DrawingXform from '../../../../../../../src/formats/xlsx/xml/drawing/drawing-xform';
import type { TwoCellAnchorModel } from '../../../../../../../src/formats/xlsx/xml/drawing/two-cell-anchor-xform';

const pos = { nativeCol: 1, nativeColOff: 0, nativeRow: 2, nativeRowOff: 5 };

describe('DrawingXform anchors', () => {
  it('falls back to editAs="oneCell" for empty editAs values', () => {
    const xform = new DrawingXform();
    const model = {
      anchors: [
        { range: { tl: pos, br: pos, editAs: '' }, picture: { rId: 'rId1' } },
        {
          range: { tl: pos, ext: { width: 10, height: 20 }, editAs: '' },
          picture: { rId: 'rId2' },
        },
      ] as unknown as TwoCellAnchorModel[],
    };
    xform.prepare(model);
    const xml = xform.toXml(model);
    expect(xml).toContain('<xdr:twoCellAnchor editAs="oneCell">');
    expect(xml).toContain('<xdr:oneCellAnchor editAs="oneCell">');
  });
});
