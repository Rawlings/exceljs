import { XMLValidator } from 'fast-xml-parser';
import { describe, it, expect } from 'vitest';
import theme1Xml from '../../../../src/formats/xlsx/theme1';

describe('default theme (theme1.xml)', () => {
  // The theme used to be read from `fixtures/theme1.xml` relative to process.cwd(), which does not
  // exist in the published package and silently degraded to an empty theme.
  it('is the full Office theme, embedded in the package', () => {
    expect(theme1Xml).toHaveLength(7893);
    expect(theme1Xml).toContain('<a:clrScheme name="Office">');
    expect(theme1Xml).toContain('<a:fontScheme name="Office">');
    expect(theme1Xml).toContain('<a:fmtScheme name="Office">');
  });

  it('is well-formed XML', () => {
    expect(XMLValidator.validate(theme1Xml)).toBe(true);
  });
});
