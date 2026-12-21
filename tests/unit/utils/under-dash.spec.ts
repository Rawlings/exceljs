import _ from '../../../src/utils/helpers/under-dash';
import util from 'node:util';

describe('under-dash', () => {
  describe('isEqual', () => {
    const values = [
      0,
      1,
      true,
      false,
      'string',
      'foobar',
      'other string',
      [],
      ['array'],
      ['array', 'foobar'],
      ['array2'],
      ['array2', 'foobar'],
      {},
      { object: 1 },
      { object: 2 },
      { object: 1, foobar: 'quux' },
      { object: 2, foobar: 'quux' },
      null,
      undefined,
      () => {},
      () => {},
      Symbol('foo'),
      Symbol('foo'),
      Symbol('bar'),
    ];

    function showVal(o: any) {
      return util.inspect(o, { compact: true });
    }

    it('works on simple values', () => {
      for (let i = 0; i < values.length; i++) {
        for (let j = 0; j < values.length; j++) {
          const a = values[i];
          const b = values[j];

          const assertion = `${showVal(a)} ${i === j ? '==' : '!='} ${showVal(b)}`;
          expect(_.isEqual(a, b)).to.equal(i === j, `expected ${assertion}`);
        }
      }
    });

    it('works on complex arrays', () => {
      for (let i = 0; i < values.length; i++) {
        for (let j = 0; j < values.length; j++) {
          const a = [values[i]];
          const b = [values[j]];

          const assertion = `${showVal(a)} ${i === j ? '==' : '!='} ${showVal(b)}`;
          expect(_.isEqual(a, b)).to.equal(i === j, `expected ${assertion}`);
        }
      }
    });

    it('works on complex objects', () => {
      for (let i = 0; i < values.length; i++) {
        for (let j = 0; j < values.length; j++) {
          const a = { key: values[i] };
          const b = { key: values[j] };

          const assertion = `${showVal(a)} ${i === j ? '==' : '!='} ${showVal(b)}`;
          expect(_.isEqual(a, b)).to.equal(i === j, `expected ${assertion}`);
        }
      }
    });
  });
});

describe('under-dash (original exceljs parity)', () => {
  it('isObject is only true for plain object tags', () => {
    expect(_.isObject({})).to.equal(true);
    expect(_.isObject(new Date())).to.equal(false);
    expect(_.isObject([])).to.equal(false);
    expect(_.isObject(null)).to.equal(false);
  });

  it('deepMerge assigns dates by reference and tolerates a falsy target', () => {
    const date = new Date(5);
    const merged = _.deepMerge({}, { a: date }) as { a: Date };
    expect(merged.a).to.equal(date);
    expect(_.deepMerge(0, { a: 1 })).to.deep.equal({ a: 1 });
  });

  it('escapeHtml does not escape apostrophes before the first special character', () => {
    expect(_.escapeHtml("it's")).to.equal("it's");
    expect(_.escapeHtml("a'b<c'")).to.equal("a'b&lt;c&apos;");
    expect(_.escapeHtml('')).to.equal('');
  });
});
