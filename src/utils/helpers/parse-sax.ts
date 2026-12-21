import { PassThrough } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Same shape as the tag objects emitted by `saxes` (without namespace processing). */
interface SaxTag {
  name: string;
  attributes: Record<string, string>;
  isSelfClosing: boolean;
}

interface OpenTagEvent {
  eventType: 'opentag';
  value: SaxTag;
}

interface TextEvent {
  eventType: 'text';
  value: string;
}

interface CloseTagEvent {
  eventType: 'closetag';
  value: SaxTag;
}

export type SaxEvent = OpenTagEvent | TextEvent | CloseTagEvent;

interface SaxStreamLike {
  pipe(destination: PassThrough): unknown;
}

// ---------------------------------------------------------------------------
// Incremental XML tokenizer
//
// A small, strict, forward-only tokenizer for the XML subset used by OOXML
// (elements, attributes, text, entities, CDATA (skipped), comments, processing
// instructions and a skipped DOCTYPE). Data is fed in pieces and events are
// produced for every complete token, so consumers can stop early without the
// rest of the document ever being scanned.
// ---------------------------------------------------------------------------

/** Maximum number of characters handed to the tokenizer at once. */
const FEED_SIZE = 64 * 1024;

const LT = 60; // <
const GT = 62; // >
const QUOTE = 34; // "
const APOS = 39; // '
const BANG = 33; // !
const QUESTION = 63; // ?
const SLASH = 47; // /
const OPEN_BRACKET = 91; // [
const CLOSE_BRACKET = 93; // ]

function isSpace(code: number): boolean {
  return code === 32 || code === 9 || code === 10 || code === 13;
}

const NAME_START = String.raw`[:A-Za-z_\u00C0-\uFFFF]`;
const NAME_CHAR = String.raw`[-:.\w\u00B7\u00C0-\uFFFF]`;
const NAME_RE = new RegExp(`^${NAME_START}${NAME_CHAR}*$`);
const ATTRIBUTE_RE = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y;
const ENTITY_RE = /&(?:#x([0-9a-fA-F]+)|#([0-9]+)|(amp|lt|gt|quot|apos));/g;
const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

function decodeEntities(raw: string): string {
  if (!raw.includes('&')) return raw;
  return raw.replace(
    ENTITY_RE,
    (match: string, hex?: string, dec?: string, named?: string): string => {
      if (named !== undefined) return NAMED_ENTITIES[named] ?? match;
      const code = hex === undefined ? parseInt(dec ?? '', 10) : parseInt(hex, 16);
      return Number.isNaN(code) || code > 0x10ffff ? match : String.fromCodePoint(code);
    },
  );
}

/** XML end-of-line handling: CRLF and lone CR both become LF. */
function normalizeNewlines(raw: string): string {
  return raw.includes('\r') ? raw.replace(/\r\n?/g, '\n') : raw;
}

function decodeText(raw: string): string {
  return decodeEntities(normalizeNewlines(raw));
}

function decodeAttributeValue(raw: string): string {
  const spaced = /[\t\r\n]/.test(raw) ? raw.replace(/\r\n|[\t\r\n]/g, ' ') : raw;
  return decodeEntities(spaced);
}

class XmlTokenizer {
  private buf = '';
  private textParts: string[] = [];
  private readonly stack: SaxTag[] = [];
  private sawRoot = false;
  private rootClosed = false;
  private started = false;
  private reportedStrayText = false;
  /** Line/column of the first character still held in `buf` (1-based line, 0-based column). */
  private line = 1;
  private column = 0;

  /** Feed more data; returns the events for every token that is now complete. */
  feed(chunk: string): SaxEvent[] {
    let data = chunk;
    if (!this.started) {
      this.started = true;
      if (data.charCodeAt(0) === 0xfeff) data = data.slice(1);
    }
    this.buf = this.buf ? this.buf + data : data;

    const events: SaxEvent[] = [];
    const { buf } = this;
    let pos = 0;
    for (;;) {
      if (pos >= buf.length) break;
      const lt = buf.indexOf('<', pos);
      if (lt === -1) {
        this.textParts.push(buf.slice(pos));
        pos = buf.length;
        break;
      }
      if (lt > pos) this.textParts.push(buf.slice(pos, lt));
      const next = this.readMarkup(buf, lt, events);
      if (next === -1) {
        // incomplete markup - wait for more data
        pos = lt;
        break;
      }
      pos = next;
    }
    this.discard(pos);
    return events;
  }

  /** Signal the end of the input; throws if the document is not complete. */
  end(): void {
    if (this.buf.trim().length > 0) {
      this.fail('unexpected end.', this.buf.length);
    }
    if (this.textParts.length > 0) this.checkStrayText(0);
    if (this.stack.length > 0) {
      this.fail(`unclosed tag: ${this.stack[this.stack.length - 1]?.name}`, this.buf.length);
    }
  }

  // -------------------------------------------------------------------------

  /**
   * Handle the markup starting at `buf[lt]` (a `<`). Returns the index after
   * the construct, or -1 if more data is needed.
   */
  private readMarkup(buf: string, lt: number, events: SaxEvent[]): number {
    const kind = buf.charCodeAt(lt + 1);
    if (Number.isNaN(kind)) return -1;

    if (kind === BANG) {
      if (buf.startsWith('<!--', lt)) {
        const end = buf.indexOf('-->', lt + 4);
        return end === -1 ? -1 : end + 3;
      }
      if (buf.startsWith('<![CDATA[', lt)) {
        const end = buf.indexOf(']]>', lt + 9);
        if (end === -1) return -1;
        if (this.stack.length === 0) this.fail('text data outside of root node.', lt + 9);
        // like `saxes` (whose cdata event was never forwarded) CDATA content produces no text
        return end + 3;
      }
      if (
        buf.length - lt < 9 &&
        ('<![CDATA['.startsWith(buf.slice(lt)) || '<!--'.startsWith(buf.slice(lt)))
      ) {
        return -1;
      }
      return this.skipDoctype(buf, lt);
    }

    if (kind === QUESTION) {
      const end = buf.indexOf('?>', lt + 2);
      return end === -1 ? -1 : end + 2;
    }

    const gt = this.findTagEnd(buf, lt + 1);
    if (gt === -1) return -1;

    this.flushText(events, lt + 1);

    if (kind === SLASH) {
      this.closeTag(buf.slice(lt + 2, gt).trim(), events, gt + 1);
    } else {
      this.openTag(buf.slice(lt + 1, gt), events, gt + 1);
    }
    return gt + 1;
  }

  private skipDoctype(buf: string, lt: number): number {
    if (!buf.startsWith('<!DOCTYPE', lt)) {
      if (buf.length - lt >= 9) this.fail('incorrect syntax.', lt + 2);
      return -1;
    }
    if (this.sawRoot) this.fail('inappropriately located doctype declaration.', lt + 9);
    let depth = 0;
    for (let i = lt + 9; i < buf.length; i++) {
      const c = buf.charCodeAt(i);
      if (c === QUOTE || c === APOS) {
        const close = buf.indexOf(buf[i] as string, i + 1);
        if (close === -1) return -1;
        i = close;
      } else if (c === OPEN_BRACKET) {
        depth++;
      } else if (c === CLOSE_BRACKET) {
        depth--;
      } else if (c === GT && depth <= 0) {
        return i + 1;
      }
    }
    return -1;
  }

  /** Index of the `>` closing the tag whose body starts at `from`, honouring quoted attribute values. */
  private findTagEnd(buf: string, from: number): number {
    const len = buf.length;
    for (let i = from; i < len; i++) {
      const c = buf.charCodeAt(i);
      if (c === GT) return i;
      if (c === QUOTE || c === APOS) {
        const close = buf.indexOf(c === QUOTE ? '"' : "'", i + 1);
        if (close === -1) return -1;
        i = close;
      } else if (c === LT) {
        this.fail('disallowed character in tag name.', i + 1);
      }
    }
    return -1;
  }

  private openTag(body: string, events: SaxEvent[], endIndex: number): void {
    const selfClosing = body.endsWith('/');
    const inner = selfClosing ? body.slice(0, -1) : body;

    let nameEnd = 0;
    while (nameEnd < inner.length && !isSpace(inner.charCodeAt(nameEnd))) nameEnd++;
    const name = inner.slice(0, nameEnd);
    if (!NAME_RE.test(name)) {
      this.fail(
        name === '' ? 'disallowed character in tag name.' : `malformed name: ${name}.`,
        endIndex,
      );
    }

    if (this.rootClosed) this.fail('documents may contain only one root.', endIndex);
    this.sawRoot = true;

    const attributes = this.parseAttributes(inner, nameEnd, endIndex);
    const tag: SaxTag = { name, attributes, isSelfClosing: selfClosing };
    events.push({ eventType: 'opentag', value: tag });
    if (selfClosing) {
      events.push({ eventType: 'closetag', value: tag });
      if (this.stack.length === 0) this.rootClosed = true;
    } else {
      this.stack.push(tag);
    }
  }

  private parseAttributes(source: string, from: number, endIndex: number): Record<string, string> {
    const attributes: Record<string, string> = Object.create(null) as Record<string, string>;
    let i = from;
    let needSpace = false;
    for (;;) {
      let j = i;
      while (j < source.length && isSpace(source.charCodeAt(j))) j++;
      if (j >= source.length) return attributes;
      if (needSpace && j === i) this.fail('no whitespace between attributes.', endIndex);

      ATTRIBUTE_RE.lastIndex = j;
      const match = ATTRIBUTE_RE.exec(source);
      if (!match) {
        this.fail(
          /^[^\s=]+\s*=/.test(source.slice(j))
            ? 'unquoted attribute value.'
            : 'attribute without value.',
          endIndex,
        );
      }
      const attrName = match[1] as string;
      if (attrName in attributes) this.fail(`duplicate attribute: ${attrName}.`, endIndex);
      attributes[attrName] = decodeAttributeValue(match[2] ?? match[3] ?? '');
      i = ATTRIBUTE_RE.lastIndex;
      needSpace = true;
    }
  }

  private closeTag(name: string, events: SaxEvent[], endIndex: number): void {
    if (name === '') this.fail('weird empty close tag.', endIndex);
    const open = this.stack.pop();
    if (open === undefined) this.fail(`unmatched closing tag: ${name}.`, endIndex);
    if (open.name !== name) this.fail('unexpected close tag.', endIndex);
    events.push({ eventType: 'closetag', value: open });
    if (this.stack.length === 0) this.rootClosed = true;
  }

  /** Emit the text collected since the last tag as a single event (inside the root only). */
  private flushText(events: SaxEvent[], failIndex: number): void {
    if (this.textParts.length === 0) return;
    if (this.stack.length === 0) {
      this.checkStrayText(failIndex);
      return;
    }
    const text = decodeText(this.textParts.join(''));
    this.textParts.length = 0;
    if (text) events.push({ eventType: 'text', value: text });
  }

  /** Text outside the root element is only allowed to be whitespace. */
  private checkStrayText(failIndex: number): void {
    if (this.stack.length > 0 || this.reportedStrayText) return;
    const stray = /\S/.test(this.textParts.join(''));
    this.textParts.length = 0;
    if (stray) {
      this.reportedStrayText = true;
      this.fail('text data outside of root node.', failIndex);
    }
  }

  // -------------------------------------------------------------------------
  // Position tracking (only needed to build error messages)

  /** Drop the first `count` characters of the buffer, keeping line/column current. */
  private discard(count: number): void {
    if (count === 0) return;
    this.advance(this.buf.slice(0, count));
    this.buf = this.buf.slice(count);
  }

  private advance(consumed: string): void {
    let last = -1;
    let from = 0;
    for (;;) {
      const nl = consumed.indexOf('\n', from);
      if (nl === -1) break;
      this.line++;
      last = nl;
      from = nl + 1;
    }
    this.column = last === -1 ? this.column + consumed.length : consumed.length - last - 1;
  }

  /** Throw a `line:column: message` error for the given index into the buffer. */
  private fail(message: string, index: number): never {
    const upTo = this.buf.slice(0, index);
    let line = this.line;
    for (let nl = upTo.indexOf('\n'); nl !== -1; nl = upTo.indexOf('\n', nl + 1)) line++;
    const lastNewline = upTo.lastIndexOf('\n');
    const column = lastNewline === -1 ? this.column + upTo.length : upTo.length - lastNewline - 1;
    throw new Error(`${line}:${column}: ${message}`);
  }
}

// ---------------------------------------------------------------------------
// Input handling
// ---------------------------------------------------------------------------

function isAsyncIterable(value: unknown): value is AsyncIterable<unknown> {
  return typeof value === 'object' && value !== null && Symbol.asyncIterator in value;
}

async function* iterateChunks(
  input: string | SaxStreamLike | AsyncIterable<unknown>,
): AsyncGenerator<string> {
  if (typeof input === 'string') {
    yield input;
    return;
  }
  // Old-style streams that cannot be async-iterated are upgraded via PassThrough
  const source: AsyncIterable<unknown> = isAsyncIterable(input)
    ? input
    : (input.pipe(new PassThrough()) as PassThrough);

  const decoder = new StringDecoder('utf8');
  for await (const chunk of source) {
    if (typeof chunk === 'string') {
      yield chunk;
    } else if (chunk instanceof Uint8Array) {
      yield decoder.write(Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength));
    } else {
      yield String(chunk);
    }
  }
  const rest = decoder.end();
  if (rest) yield rest;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Incrementally parse XML into batches of SAX-style events.
 *
 * Events are produced lazily, a bounded slice of the input at a time, so a
 * consumer that stops iterating (or throws) never causes the remainder of the
 * document to be scanned. Malformed XML rejects with a `line:column: message`
 * error.
 */
export default async function* parseSax(
  iterable: string | SaxStreamLike | AsyncIterable<unknown>,
): AsyncGenerator<SaxEvent[]> {
  const tokenizer = new XmlTokenizer();
  let sawData = false;
  for await (const chunk of iterateChunks(iterable)) {
    for (let start = 0; start < chunk.length; start += FEED_SIZE) {
      sawData = true;
      const events = tokenizer.feed(chunk.slice(start, start + FEED_SIZE));
      if (events.length > 0) yield events;
    }
  }
  if (sawData) tokenizer.end();
}
