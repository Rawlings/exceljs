import BaseXform from '../base-xform.js';
import type XmlStream from '../../../../utils/stream/xml-stream.js';
import type { SaxNode } from '../base-xform.js';

export interface WorkbookCalcPropertiesModel {
  fullCalcOnLoad?: boolean;
}

class WorkbookCalcPropertiesXform extends BaseXform {
  override render(xmlStream: XmlStream, model: WorkbookCalcPropertiesModel) {
    xmlStream.leafNode('calcPr', {
      calcId: 171027,
      fullCalcOnLoad: model.fullCalcOnLoad ? 1 : undefined,
    });
  }

  override parseOpen(node: SaxNode) {
    if (node.name === 'calcPr') {
      this.model = {};
      return true;
    }
    return false;
  }

  override parseText() {}

  override parseClose() {
    return false;
  }
}

export default WorkbookCalcPropertiesXform;
