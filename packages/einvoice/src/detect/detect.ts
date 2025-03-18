import { decodeXml, inspectRoot } from '../xml/read';

export type DocumentSyntax = 'UBL_INVOICE' | 'UBL_CREDIT_NOTE' | 'CII' | 'PDF' | 'UNKNOWN';

export const UBL_INVOICE_NAMESPACE = 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2';
export const UBL_CREDIT_NOTE_NAMESPACE =
  'urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2';
export const CII_NAMESPACE = 'urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100';

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-

/**
 * Detects the syntax of an uploaded file from its content (never from the file name).
 * The decision uses the namespace of the root element, so any prefix works.
 */
export function detectFormat(input: Uint8Array | string): DocumentSyntax {
  if (typeof input !== 'string') {
    // A PDF may start with a few junk bytes; readers accept the marker within the first 1024.
    const limit = Math.min(input.length - PDF_MAGIC.length, 1024);
    for (let offset = 0; offset <= limit; offset += 1) {
      if (PDF_MAGIC.every((byte, index) => input[offset + index] === byte)) {
        return 'PDF';
      }
    }
  } else if (input.startsWith('%PDF-')) {
    return 'PDF';
  }

  let root;
  try {
    root = inspectRoot(decodeXml(input));
  } catch {
    return 'UNKNOWN';
  }
  if (root?.name === 'Invoice' && root.namespace === UBL_INVOICE_NAMESPACE) {
    return 'UBL_INVOICE';
  }
  if (root?.name === 'CreditNote' && root.namespace === UBL_CREDIT_NOTE_NAMESPACE) {
    return 'UBL_CREDIT_NOTE';
  }
  if (root?.name === 'CrossIndustryInvoice' && root.namespace === CII_NAMESPACE) {
    return 'CII';
  }
  return 'UNKNOWN';
}
