import colCache from '../../../src/utils/data/col-cache';
import Cell from '../../../src/core/cell';
import Enums from '../../../src/core/enums';

const sheetMock: any = {
  reset() {
    this.rows = [];
    this.columns = [];
  },
  findRow(num: any): any {
    return this.rows[num];
  },
  getRow(num: any): any {
    return this.rows[num] || this.createRow(num);
  },
  findColumn(num: any): any {
    return this.columns[num];
  },
  getColumn(num: any): any {
    return this.columns[num] || this.createColumn(num);
  },
  createRow(num: any): any {
    this.rows[num] = {
      cells: [],
      findCell(col: any) {
        return this.cells[col];
      },
      getCell(col: any) {
        return this.cells[col] || this.createCell(col);
      },
      createCell(col: any) {
        const address = colCache.encodeAddress(this.number, col);
        const column = sheetMock.getColumn(col);
        return (this.cells[col] = new Cell(this, column, address));
      },
      number: num,
      get worksheet() {
        return sheetMock;
      },
    };
    return this.rows[num];
  },
  createColumn(num: any) {
    this.columns[num] = {
      number: num,
      letter: colCache.n2l(num),
    };
    return this.columns[num];
  },
  getCell(address: any) {
    const fullAddress = colCache.decodeAddress(address);
    const row = this.getRow(fullAddress.row);
    return row.getCell(fullAddress.col);
  },
  findCell(address: any) {
    const fullAddress = colCache.decodeAddress(address);
    const row = this.getRow(fullAddress.row);
    return row && row.findCell(fullAddress.col);
  },
};
const fonts = {
  arialBlackUI14: {
    name: 'Arial Black',
    family: 2,
    size: 14,
    underline: true,
    italic: true,
  },
  comicSansUdB16: {
    name: 'Comic Sans MS',
    family: 4,
    size: 16,
    underline: 'double',
    bold: true,
  },
  broadwayRedOutline20: {
    name: 'Broadway',
    family: 5,
    size: 20,
    outline: true,
    color: { argb: 'FFFF0000' },
  },
};

describe('Cell', () => {
  beforeEach(() => {
    sheetMock.reset();
  });
  it('stores values', () => {
    sheetMock.getRow(1);
    sheetMock.getColumn(1);

    const a1 = sheetMock.getCell('A1');

    expect(a1.address).to.equal('A1');
    expect(a1.$col$row).to.equal('$A$1');

    expect(a1.type).to.equal(Enums.ValueType.Null);

    expect((a1.value = 5)).to.equal(5);
    expect(a1.value).to.equal(5);
    expect(a1.type).to.equal(Enums.ValueType.Number);

    const strValue = 'Hello, World!';
    expect((a1.value = strValue)).to.equal(strValue);
    expect(a1.value).to.equal(strValue);
    expect(a1.type).to.equal(Enums.ValueType.String);

    const dateValue = new Date();
    expect((a1.value = dateValue)).to.equal(dateValue);
    expect(a1.value).to.equal(dateValue);
    expect(a1.type).to.equal(Enums.ValueType.Date);

    let formulaValue: any = { formula: 'A2', result: 5 };
    expect((a1.value = formulaValue)).to.deep.equal(formulaValue);
    expect(a1.value).to.deep.equal(formulaValue);
    expect(a1.type).to.equal(Enums.ValueType.Formula);

    // no result
    formulaValue = { formula: 'A3' };
    expect((a1.value = formulaValue)).to.deep.equal(formulaValue);
    expect(a1.value).to.deep.equal({ formula: 'A3' });
    expect(a1.type).to.equal(Enums.ValueType.Formula);

    const hyperlinkValue = {
      hyperlink: 'http://www.link.com',
      text: 'www.link.com',
    };
    expect((a1.value = hyperlinkValue)).to.deep.equal(hyperlinkValue);
    expect(a1.value).to.deep.equal(hyperlinkValue);
    expect(a1.type).to.equal(Enums.ValueType.Hyperlink);

    expect((a1.value = null)).to.be.null;
    expect(a1.type).to.equal(Enums.ValueType.Null);

    expect((a1.value = { json: 'data' })).to.deep.equal({ json: 'data' });
    expect(a1.type).to.equal(Enums.ValueType.String);
  });
  it('validates options on construction', () => {
    const row = sheetMock.getRow(1);
    const column = sheetMock.getColumn(1);

    expect(() => {
      new (Cell as any)();
    }).to.throw(Error);
    expect(() => {
      new (Cell as any)(row);
    }).to.throw(Error);
    expect(() => {
      new (Cell as any)(row, 'A');
    }).to.throw(Error);
    expect(() => {
      new (Cell as any)(row, 'Hello, World!');
    }).to.throw(Error);
    expect(() => {
      new (Cell as any)(null, null, 'A1');
    }).to.throw(Error);
    expect(() => {
      new (Cell as any)(row, null, 'A1');
    }).to.throw(Error);
    expect(() => {
      new (Cell as any)(null, column, 'A1');
    }).to.throw(Error);
  });
  it('merges', () => {
    const a1 = sheetMock.getCell('A1');
    const a2 = sheetMock.getCell('A2');

    a1.value = 5;
    a2.value = 'Hello, World!';

    a2.merge(a1);

    expect(a2.value).to.equal(5);
    expect(a2.type).to.equal(Enums.ValueType.Merge);
    expect(a1._mergeCount).to.equal(1);
    expect(a1.isMerged).to.be.ok;
    expect(a2.isMerged).to.be.ok;
    expect(a2.isMergedTo(a1)).to.be.ok;
    expect(a2.master).to.equal(a1);
    expect(a1.master).to.equal(a1);

    // assignment of slaves write to the master
    a2.value = 7;
    expect(a1.value).to.equal(7);

    // assignment of strings should add 1 ref
    const strValue = 'Boo!';
    a2.value = strValue;
    expect(a1.value).to.equal(strValue);

    // unmerge should work also
    a2.unmerge();
    expect(a2.type).to.equal(Enums.ValueType.Null);
    expect(a1._mergeCount).to.equal(0);
    expect(a1.isMerged).to.not.be.ok;
    expect(a2.isMerged).to.not.be.ok;
    expect(a2.isMergedTo(a1)).to.not.be.ok;
    expect(a2.master).to.equal(a2);
    expect(a1.master).to.equal(a1);
  });

  it('upgrades from string to hyperlink', () => {
    sheetMock.getRow(1);
    sheetMock.getColumn(1);

    const a1 = sheetMock.getCell('A1');

    const strValue = 'www.link.com';
    const linkValue = 'http://www.link.com';

    a1.value = strValue;

    a1._upgradeToHyperlink(linkValue);

    expect(a1.type).to.equal(Enums.ValueType.Hyperlink);
  });

  it("doesn't upgrade from non-string to hyperlink", () => {
    sheetMock.getRow(1);
    sheetMock.getColumn(1);

    const a1 = sheetMock.getCell('A1');

    const linkValue = 'http://www.link.com';

    // null
    a1._upgradeToHyperlink(linkValue);
    expect(a1.type).to.equal(Enums.ValueType.Null);

    // number
    a1.value = 5;
    a1._upgradeToHyperlink(linkValue);
    expect(a1.type).to.equal(Enums.ValueType.Number);

    // date
    a1.value = new Date();
    a1._upgradeToHyperlink(linkValue);
    expect(a1.type).to.equal(Enums.ValueType.Date);

    // formula
    a1.value = { formula: 'A2' };
    a1._upgradeToHyperlink(linkValue);
    expect(a1.type).to.equal(Enums.ValueType.Formula);

    // hyperlink
    a1.value = { hyperlink: 'http://www.link2.com', text: 'www.link2.com' };
    a1._upgradeToHyperlink(linkValue);
    expect(a1.type).to.deep.equal(Enums.ValueType.Hyperlink);

    // cleanup
    a1.value = null;
  });

  it('inherits column styles', () => {
    sheetMock.getRow(1);
    const column = sheetMock.getColumn(1);

    column.style = {
      font: fonts.arialBlackUI14,
    };

    const a1 = sheetMock.getCell('A1');
    expect(a1.font).to.deep.equal(fonts.arialBlackUI14);
  });

  it('inherits row styles', () => {
    const row = sheetMock.getRow(1);
    sheetMock.getColumn(1);

    row.style = {
      font: fonts.broadwayRedOutline20,
    };

    const a1 = sheetMock.getCell('A1');
    expect(a1.font).to.deep.equal(fonts.broadwayRedOutline20);
  });

  it('has effective types', () => {
    sheetMock.getRow(1);
    sheetMock.getColumn(1);

    const a1 = sheetMock.getCell('A1');

    expect(a1.type).to.equal(Enums.ValueType.Null);
    expect(a1.effectiveType).to.equal(Enums.ValueType.Null);

    a1.value = 5;
    expect(a1.type).to.equal(Enums.ValueType.Number);
    expect(a1.effectiveType).to.equal(Enums.ValueType.Number);

    a1.value = 'Hello, World!';
    expect(a1.type).to.equal(Enums.ValueType.String);
    expect(a1.effectiveType).to.equal(Enums.ValueType.String);

    a1.value = new Date();
    expect(a1.type).to.equal(Enums.ValueType.Date);
    expect(a1.effectiveType).to.equal(Enums.ValueType.Date);

    a1.value = { formula: 'A2', result: 5 };
    expect(a1.type).to.deep.equal(Enums.ValueType.Formula);
    expect(a1.effectiveType).to.equal(Enums.ValueType.Number);

    a1.value = { formula: 'A2', result: 'Hello, World!' };
    expect(a1.type).to.deep.equal(Enums.ValueType.Formula);
    expect(a1.effectiveType).to.equal(Enums.ValueType.String);

    a1.value = { hyperlink: 'http://www.link.com', text: 'www.link.com' };
    expect(a1.type).to.deep.equal(Enums.ValueType.Hyperlink);
    expect(a1.effectiveType).to.equal(Enums.ValueType.Hyperlink);
  });

  it('shares formulas', () => {
    const a1 = sheetMock.getCell('A1');
    const b1 = sheetMock.getCell('B1');
    const c1 = sheetMock.getCell('C1');

    a1.value = 1;
    b1.value = { formula: 'A1+1', result: 2 };
    c1.value = { sharedFormula: 'B1', result: 3 };

    expect(b1.type).to.equal(Enums.ValueType.Formula);
    expect(b1.formulaType).to.equal(Enums.FormulaType.Master);
    expect(c1.type).to.equal(Enums.ValueType.Formula);
    expect(c1.formulaType).to.equal(Enums.FormulaType.Shared);
    expect(c1.formula).to.equal('B1+1');
  });

  it('escapes dangerous html', () => {
    const a1 = sheetMock.getCell('A1');

    a1.value = '<script>alert("yoohoo")</script>';

    expect(a1.html).to.equal('&lt;script&gt;alert(&quot;yoohoo&quot;)&lt;/script&gt;');
  });
  it('can set comment', () => {
    const a1 = sheetMock.getCell('A1');

    const comment = {
      texts: [
        {
          font: {
            size: 12,
            color: { theme: 0 },
            name: 'Calibri',
            family: 2,
            scheme: 'minor',
          },
          text: 'This is ',
        },
      ],
      margins: {
        insetmode: 'auto',
        inset: [0.13, 0.13, 0.25, 0.25],
      },
      protection: {
        locked: 'True',
        lockText: 'True',
      },
      editAs: 'twoCells',
    };

    a1.note = comment;
    a1.value = 'test set value';

    expect(a1.model.comment.type).to.equal('note');
    expect(a1.model.comment.note).to.deep.equal(comment);
  });

  it('Cell comments supports setting margins, protection, and position properties', () => {
    const a1 = sheetMock.getCell('A1');

    const comment = {
      texts: [
        {
          font: {
            size: 12,
            color: { theme: 0 },
            name: 'Calibri',
            family: 2,
            scheme: 'minor',
          },
          text: 'This is ',
        },
      ],
      protection: {
        locked: 'False',
        lockText: 'True',
      },
    };

    a1.note = comment;
    a1.value = 'test set value';

    expect(a1.model.comment.type).to.equal('note');
    expect(a1.model.comment.note.texts).to.deep.equal(comment.texts);
    expect(a1.model.comment.note.protection).to.deep.equal(comment.protection);
    expect(a1.model.comment.note.margins.insetmode).to.equal('auto');
    expect(a1.model.comment.note.margins.inset).to.deep.equal([0.13, 0.13, 0.25, 0.25]);
    expect(a1.model.comment.note.editAs).to.equal('absolute');
  });
});

describe('Cell (original exceljs parity)', () => {
  const makeCell = async (address = 'A1') => {
    const { default: Excel } = await import('../../../src/index');
    const ws = new Excel.Workbook().addWorksheet('S');
    return { ws, cell: ws.getCell(address) };
  };

  it('numFmt and fill are undefined when not set', async () => {
    const { cell } = await makeCell();
    expect(cell.numFmt).to.equal(undefined);
    expect(cell.fill).to.equal(undefined);
  });

  it('falsy formula results give empty text and csv', async () => {
    const { ws } = await makeCell();
    for (const [address, result] of [
      ['A1', 0],
      ['A2', false],
    ] as const) {
      const cell = ws.getCell(address);
      cell.value = { formula: 'B1', result };
      expect(cell.text).to.equal('');
      expect(cell.toCsvString()).to.equal('');
    }
    const num = ws.getCell('A3');
    num.value = { formula: 'B1', result: 5 };
    expect(num.text).to.equal('5');
    const date = new Date(Date.UTC(2020, 1, 2));
    const d = ws.getCell('A4');
    d.value = { formula: 'B1', result: date };
    expect(d.text).to.equal(date.toString());
    expect(d.toCsvString()).to.equal(date.toString());
  });

  it('an empty row numFmt falls through to the column numFmt', async () => {
    const { ws } = await makeCell();
    ws.getColumn(1).numFmt = '0.0';
    ws.getRow(2).style = { numFmt: '' };
    expect(ws.getCell('A2').numFmt).to.equal('0.0');
  });

  it('shared string models keep the SharedString type', async () => {
    const { cell } = await makeCell();
    cell.model = { address: 'A1', type: Enums.ValueType.SharedString, value: 5 };
    expect(cell.type).to.equal(Enums.ValueType.SharedString);
    expect(cell.effectiveType).to.equal(Enums.ValueType.SharedString);
    expect(cell.text).to.equal('5');
  });

  it('setting the value of a merged cell sets its master value', async () => {
    const { ws } = await makeCell();
    const master = ws.getCell('A1');
    const slave = ws.getCell('B1');
    slave.merge(master);
    slave.value = 9;
    expect(master.value).to.equal(9);
    expect(slave.type).to.equal(Enums.ValueType.Merge);
  });

  it('html only escapes from the first of " & < >', async () => {
    const { ws } = await makeCell();
    const a = ws.getCell('A1');
    a.value = "it's";
    expect(a.html).to.equal("it's");
    a.value = "it's & x'";
    expect(a.html).to.equal("it's &amp; x&apos;");
  });

  it('constructor reports an invalid address', () => {
    const row: any = { number: 1, style: {} };
    const column: any = { number: 1, style: {} };
    expect(() => new Cell(row, column)).to.throw('Invalid Address: undefined');
    expect(() => new Cell(row, undefined, 'A1')).to.throw('A Cell needs a Row');
  });
});
