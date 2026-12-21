import _ from '../../../../utils/helpers/under-dash.js';

import { Range } from '../../../../core/range.js';
import colCache from '../../../../utils/data/col-cache.js';
import * as Enums from '../../../../core/enums.js';

interface MergeInput {
  address: string;
  master: string;
}

interface CellLike {
  type: number;
  address?: string;
  master?: string;
}

interface RowLike {
  cells: (CellLike | undefined)[];
}

class Merges {
  merges: Record<string, Range>;
  hash: Record<string, Range>;

  constructor() {
    // optional mergeCells is array of ranges (like the xml)
    this.merges = {};
    this.hash = {};
  }

  add(merge: MergeInput) {
    // merge is {address, master}
    if (this.merges[merge.master]) {
      this.merges[merge.master].expandToAddress(merge.address);
    } else {
      const range = `${merge.master}:${merge.address}`;
      this.merges[merge.master] = new Range(range);
    }
  }

  get mergeCells() {
    return _.map(this.merges, (merge) => merge.range);
  }

  reconcile(mergeCells: string[], rows: RowLike[]) {
    // reconcile merge list with merge cells
    _.each(mergeCells, (merge) => {
      const dimensions = colCache.decode(merge) as {
        top: number;
        bottom: number;
        left: number;
        right: number;
        tl: string;
      };
      for (let i = dimensions.top; i <= dimensions.bottom; i++) {
        const row = rows[i - 1];
        for (let j = dimensions.left; j <= dimensions.right; j++) {
          const cell = row.cells[j - 1];
          if (!cell) {
            // nulls are not included in document - so if master cell has no value - add a null one here
            row.cells[j] = {
              type: Enums.ValueType.Null,
              address: colCache.encodeAddress(i, j),
            };
          } else if (cell.type === Enums.ValueType.Merge) {
            cell.master = dimensions.tl;
          }
        }
      }
    });
  }

  getMasterAddress(address: string): string | undefined {
    // if address has been merged, return its master's address. Assumes reconcile has been called
    const range = this.hash[address];
    return range?.tl;
  }
}

export default Merges;
