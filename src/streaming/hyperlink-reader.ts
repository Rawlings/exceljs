import { EventEmitter } from 'node:events';
import parseSax from '../utils/helpers/parse-sax.js';
import * as Enums from '../core/enums.js';
import { RelType } from '../formats/xlsx/rel-type.js';

// ---------------------------------------------------------------------------
// HyperlinkReader
// ---------------------------------------------------------------------------

interface HyperlinkRelationship {
  type: number;
  rId: string;
  target: string | undefined;
  targetMode: string | undefined;
}

export interface HyperlinkReaderOptions {
  workbook?: unknown;
  id?: number | string;
  iterator?: AsyncIterable<unknown>;
  options?: { hyperlinks?: string; [key: string]: unknown };
}

class HyperlinkReader extends EventEmitter {
  workbook: unknown;
  id: number | string;
  iterator: AsyncIterable<unknown>;
  options: { hyperlinks?: string; [key: string]: unknown };
  hyperlinks: Record<string, HyperlinkRelationship> | null;

  constructor({ workbook, id, iterator, options }: HyperlinkReaderOptions = {}) {
    super();
    this.workbook = workbook;
    this.id = id ?? 0;
    this.iterator = iterator ?? (async function* () {})();
    this.options = options ?? {};
    this.hyperlinks = null;
  }

  get count() {
    return this.hyperlinks ? Object.keys(this.hyperlinks).length : 0;
  }

  each(fn: (hyperlink: HyperlinkRelationship, rId: string) => void): void {
    if (this.hyperlinks) {
      Object.entries(this.hyperlinks).forEach(([rId, hl]) => fn(hl, rId));
    }
  }

  async read(): Promise<void> {
    const { iterator, options } = this;
    let emitHyperlinks = false;
    let hyperlinks: Record<string, HyperlinkRelationship> | null = null;
    switch (options.hyperlinks) {
      case 'emit':
        emitHyperlinks = true;
        break;
      case 'cache':
        this.hyperlinks = hyperlinks = {};
        break;
      default:
        break;
    }

    if (!emitHyperlinks && !hyperlinks) {
      this.emit('finished');
      return;
    }

    try {
      for await (const events of parseSax(iterator)) {
        for (const event of events) {
          if (event.eventType === 'opentag' && event.value.name === 'Relationship') {
            const { attributes } = event.value;
            if (attributes.Type === RelType.Hyperlink) {
              const relationship: HyperlinkRelationship = {
                type: Enums.RelationshipType.Styles,
                rId: attributes.Id ?? '',
                target: attributes.Target,
                targetMode: attributes.TargetMode,
              };
              if (emitHyperlinks) {
                this.emit('hyperlink', relationship);
              } else if (hyperlinks) {
                hyperlinks[relationship.rId] = relationship;
              }
            }
          }
        }
      }
      this.emit('finished');
    } catch (error) {
      this.emit('error', error);
    }
  }
}

export default HyperlinkReader;
