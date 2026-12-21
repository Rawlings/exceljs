import _ from '../../../../utils/helpers/under-dash.js';
import BaseXform from '../base-xform.js';
import type XmlStream from '../../../../utils/stream/xml-stream.js';
import type { SaxNode } from '../base-xform.js';

export interface PageSetupModel {
  paperSize?: number;
  orientation?: string;
  horizontalDpi?: number;
  verticalDpi?: number;
  pageOrder?: string;
  blackAndWhite?: boolean;
  draft?: boolean;
  cellComments?: string;
  errors?: string;
  scale?: number;
  fitToWidth?: number;
  fitToHeight?: number;
  firstPageNumber?: number;
  useFirstPageNumber?: boolean;
  usePrinterDefaults?: boolean;
  copies?: number;
}

function booleanToXml(model: unknown) {
  return model ? '1' : undefined;
}
function pageOrderToXml(model: string | undefined) {
  switch (model) {
    case 'overThenDown':
      return model;
    case undefined:
    default:
      return undefined;
  }
}
function cellCommentsToXml(model: string | undefined) {
  switch (model) {
    case 'atEnd':
    case 'asDisplyed':
      return model;
    case undefined:
    default:
      return undefined;
  }
}
function errorsToXml(model: string | undefined) {
  switch (model) {
    case 'dash':
    case 'blank':
    case 'NA':
      return model;
    case undefined:
    default:
      return undefined;
  }
}
function pageSizeToModel(value: string | undefined) {
  return value !== undefined ? parseInt(value, 10) : undefined;
}

class PageSetupXform extends BaseXform {
  override get tag() {
    return 'pageSetup';
  }

  override render(xmlStream: XmlStream, model: PageSetupModel | undefined) {
    if (model) {
      const attributes = {
        paperSize: model.paperSize,
        orientation: model.orientation,
        horizontalDpi: model.horizontalDpi,
        verticalDpi: model.verticalDpi,
        pageOrder: pageOrderToXml(model.pageOrder),
        blackAndWhite: booleanToXml(model.blackAndWhite),
        draft: booleanToXml(model.draft),
        cellComments: cellCommentsToXml(model.cellComments),
        errors: errorsToXml(model.errors),
        scale: model.scale,
        fitToWidth: model.fitToWidth,
        fitToHeight: model.fitToHeight,
        firstPageNumber: model.firstPageNumber,
        useFirstPageNumber: booleanToXml(model.firstPageNumber),
        usePrinterDefaults: booleanToXml(model.usePrinterDefaults),
        copies: model.copies,
      };
      if (_.some(attributes, (value) => value !== undefined)) {
        xmlStream.leafNode(this.tag, attributes);
      }
    }
  }

  override parseOpen(node: SaxNode): boolean {
    switch (node.name) {
      case this.tag: {
        const attrs = node.attributes as Record<string, string>;
        this.model = {
          paperSize: pageSizeToModel(attrs.paperSize),
          orientation: attrs.orientation || 'portrait',
          horizontalDpi: parseInt(attrs.horizontalDpi || '4294967295', 10),
          verticalDpi: parseInt(attrs.verticalDpi || '4294967295', 10),
          pageOrder: attrs.pageOrder || 'downThenOver',
          blackAndWhite: attrs.blackAndWhite === '1',
          draft: attrs.draft === '1',
          cellComments: attrs.cellComments || 'None',
          errors: attrs.errors || 'displayed',
          scale: parseInt(attrs.scale || '100', 10),
          fitToWidth: parseInt(attrs.fitToWidth || '1', 10),
          fitToHeight: parseInt(attrs.fitToHeight || '1', 10),
          firstPageNumber: parseInt(attrs.firstPageNumber || '1', 10),
          useFirstPageNumber: attrs.useFirstPageNumber === '1',
          usePrinterDefaults: attrs.usePrinterDefaults === '1',
          copies: parseInt(attrs.copies || '1', 10),
        };
        return true;
      }
      default:
        return false;
    }
  }

  override parseText() {}

  override parseClose() {
    return false;
  }
}

export default PageSetupXform;
