import { describe, expect, it } from 'vitest';

import parseSax from '../../../../../../../src/utils/helpers/parse-sax';
import VmlNotesXform from '../../../../../../../src/formats/xlsx/xml/comment/vml-notes-xform';
import type { VmlShapeModel } from '../../../../../../../src/formats/xlsx/xml/comment/vml-shape-xform';

// Expected strings below were captured from exceljs@4.4.0 (byte-for-byte parity).

function render(editAs: string | undefined, inset: number[] = [0.25, 0.25, 0.35, 0.07]) {
  const comment = {
    ref: 'B3',
    refAddress: { row: 3, col: 2 },
    note: {
      texts: [],
      editAs,
      margins: { insetmode: 'custom', inset },
      protection: { locked: 'True', lockText: 'True' },
    },
  } as unknown as VmlShapeModel;
  return new VmlNotesXform().toXml({ comments: [comment] });
}

function clientData(xml: string) {
  return /<x:ClientData[\s\S]*<\/x:ClientData>/.exec(xml)?.[0];
}

describe('VmlNotesXform', () => {
  it('renders position elements per editAs like the reference implementation', () => {
    const anchorAndFriends =
      '<x:Anchor>2, 6, 1, 14, 4, 2, 5, 16</x:Anchor><x:Locked>True</x:Locked>' +
      '<x:AutoFill>False</x:AutoFill><x:LockText>True</x:LockText><x:Row>2</x:Row><x:Column>1</x:Column></x:ClientData>';
    const open = '<x:ClientData ObjectType="Note">';

    expect(clientData(render(undefined))).toBe(open + anchorAndFriends);
    expect(clientData(render('twoCells'))).toBe(open + anchorAndFriends);
    expect(clientData(render('oneCells'))).toBe(`${open}<x:SizeWithCells/>${anchorAndFriends}`);
    expect(clientData(render('absolute'))).toBe(
      `${open}<x:MoveWithCells/><x:SizeWithCells/>${anchorAndFriends}`,
    );
  });

  it('renders textbox insets without padding the converted values', () => {
    expect(render('twoCells')).toContain('inset="2.5mm,2.5mm,3.5mm,0.7000000000000001mm"');
    expect(render('twoCells', [0.1, 0.2, 0.3, 1])).toContain('inset="1mm,2mm,3mm,10mm"');
  });

  it('parses editAs from the position elements', async () => {
    const shape = (position: string) =>
      `<v:shape><x:ClientData ObjectType="Note">${position}<x:Anchor>1,2</x:Anchor></x:ClientData></v:shape>`;
    const xml =
      `<xml>${shape('')}${shape('<x:SizeWithCells/>')}` +
      `${shape('<x:MoveWithCells/><x:SizeWithCells/>')}${shape('<x:MoveWithCells/>')}</xml>`;
    const model = await new VmlNotesXform().parse(parseSax(xml));
    expect(model.comments.map((comment: VmlShapeModel) => comment.editAs)).toEqual([
      'twoCells',
      'oneCells',
      'absolute',
      'oneCells',
    ]);
  });

  it('parses shapes without textbox / client data to null members', async () => {
    const model = await new VmlNotesXform().parse(parseSax('<xml><v:shape id="s"/></xml>'));
    expect(model.comments).toStrictEqual([
      {
        margins: { insetmode: undefined, inset: null },
        anchor: null,
        editAs: null,
        protection: null,
      },
    ]);
  });
});
