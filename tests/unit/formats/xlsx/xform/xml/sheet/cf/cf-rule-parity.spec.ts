// Regressions against the output of the original exceljs v4.4.0 CfRuleXform.
import { PassThrough } from 'node:stream';
import { describe, it, expect } from 'vitest';
import parseSax from '../../../../../../../../src/utils/helpers/parse-sax';
import CfRuleXform from '../../../../../../../../src/formats/xlsx/xml/sheet/cf/cf-rule-xform';

async function parse(xml: string) {
  const stream = new PassThrough();
  stream.end(xml);
  return new CfRuleXform().parse(parseSax(stream));
}

describe('CfRuleXform parity with original exceljs', () => {
  it('renders top10 attributes in the original order (percent, bottom, rank)', () => {
    const xml = new CfRuleXform().toXml({
      type: 'top10',
      dxfId: 1,
      priority: 2,
      rank: 5,
      percent: true,
      bottom: true,
    });
    expect(xml).toBe(
      '<cfRule type="top10" dxfId="1" priority="2" percent="1" bottom="1" rank="5"/>',
    );
  });

  it.each([
    'containsText',
    'containsBlanks',
    'notContainsBlanks',
    'containsErrors',
    'notContainsErrors',
  ])('parses %s rules as type containsText with the original type as operator', async (type) => {
    const model = await parse(
      `<cfRule type="${type}" dxfId="1" priority="1"><formula>NOT(ISERROR(SEARCH("a",A1)))</formula></cfRule>`,
    );
    expect(model).toMatchObject({ type: 'containsText', operator: type });
  });
});
