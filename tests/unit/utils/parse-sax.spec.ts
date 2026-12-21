import parseSax, { type SaxEvent } from '../../../src/utils/helpers/parse-sax';

async function collect(input: Parameters<typeof parseSax>[0]): Promise<SaxEvent[]> {
  const events: SaxEvent[] = [];
  for await (const batch of parseSax(input)) {
    events.push(...batch);
  }
  return events;
}

function summarise(events: SaxEvent[]) {
  return events.map((e) =>
    e.eventType === 'text'
      ? `text:${e.value}`
      : `${e.eventType}:${e.value.name}${
          e.eventType === 'opentag' ? JSON.stringify({ ...e.value.attributes }) : ''
        }`,
  );
}

describe('parseSax', () => {
  it('emits opentag, text and closetag events like saxes', async () => {
    const events = await collect(
      '<?xml version="1.0"?>\n<a x="1" y=\'two\'><b/>t&amp;&lt;&#65;&#x42;<!-- c --></a>',
    );
    expect(summarise(events)).to.deep.equal([
      'opentag:a{"x":"1","y":"two"}',
      'opentag:b{}',
      'closetag:b',
      'text:t&<AB',
      'closetag:a',
    ]);
    const [open, selfClosed] = events;
    expect(open).to.deep.equal({
      eventType: 'opentag',
      value: { name: 'a', attributes: { x: '1', y: 'two' }, isSelfClosing: false },
    });
    expect(selfClosed?.eventType === 'opentag' && selfClosed.value.isSelfClosing).to.equal(true);
  });

  it('keeps whitespace text between elements and prefixed names', async () => {
    const events = await collect('<r:a xmlns:r="u">\n  <r:b r:id="x"/>\n</r:a>');
    expect(summarise(events)).to.deep.equal([
      'opentag:r:a{"xmlns:r":"u"}',
      'text:\n  ',
      'opentag:r:b{"r:id":"x"}',
      'closetag:r:b',
      'text:\n',
      'closetag:r:a',
    ]);
  });

  it('normalises line endings and whitespace in attribute values', async () => {
    const events = await collect('<a s="one\n two\tthree" >x\r\ny\rz</a>');
    expect(summarise(events)).to.deep.equal([
      'opentag:a{"s":"one  two three"}',
      'text:x\ny\nz',
      'closetag:a',
    ]);
  });

  it('does not report CDATA content as text (saxes parity) and keeps text around it', async () => {
    const events = await collect('<a>x<![CDATA[<hidden>]]>y</a>');
    expect(summarise(events)).to.deep.equal(['opentag:a{}', 'text:xy', 'closetag:a']);
  });

  it('yields identical events however the input is chunked', async () => {
    const xml = '<a k="v&amp;w"><b>caf\u00e9 &amp; \u20ac</b><c d="1"/></a>';
    const whole = summarise(await collect(xml));
    const bytes = Buffer.from(xml);
    const results = await Promise.all(
      [1, 2, 3, 7].map((size) => {
        const chunks: Buffer[] = [];
        for (let i = 0; i < bytes.length; i += size) chunks.push(bytes.subarray(i, i + size));
        async function* source() {
          yield* chunks;
        }
        return collect(source());
      }),
    );
    for (const events of results) {
      expect(summarise(events)).to.deep.equal(whole);
    }
  });

  it('is lazy: stopping early does not consume the rest of the input', async () => {
    let produced = 0;
    async function* source() {
      yield '<a>';
      for (let i = 0; i < 1000; i++) {
        produced++;
        yield `<b>${'x'.repeat(100)}</b>`;
      }
      yield '</a>';
    }
    for await (const batch of parseSax(source())) {
      if (batch.length > 0) break;
    }
    expect(produced).to.be.lessThan(5);
  });

  it('slices huge single chunks so consumers can stop early', async () => {
    const xml = `<a>${'<b>1</b>'.repeat(200000)}</a>`;
    let batches = 0;
    for await (const batch of parseSax(xml)) {
      batches++;
      expect(batch.length).to.be.lessThan(50000);
      if (batches === 2) break;
    }
    expect(batches).to.equal(2);
  });

  it('reports errors as line:column: message', async () => {
    await expect(collect('<?xml version="1.0"?>\n<a>\n</b>')).rejects.toThrow(
      '3:4: unexpected close tag.',
    );
    await expect(collect('<?xml version="1.0"?>\nfoo\n<a/>')).rejects.toThrow(
      '3:1: text data outside of root node.',
    );
    await expect(collect('<a b=c/>')).rejects.toThrow('unquoted attribute value.');
    await expect(collect('<a b="1" b="2"/>')).rejects.toThrow('duplicate attribute: b.');
    await expect(collect('<a><b></b>')).rejects.toThrow('unclosed tag: a');
  });

  it('produces nothing for empty input', async () => {
    expect(await collect('')).to.deep.equal([]);
  });
});
