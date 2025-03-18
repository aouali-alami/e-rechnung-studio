import { XMLParser, XMLValidator } from 'fast-xml-parser';

export class XmlReadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'XmlReadError';
  }
}

const ATTRIBUTE_PREFIX = '@_';
const TEXT_KEY = '#text';

// Every value stays a string: amounts must never pass through a JS float.
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: ATTRIBUTE_PREFIX,
  textNodeName: TEXT_KEY,
  alwaysCreateTextNode: true,
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
  ignoreDeclaration: true,
  ignorePiTags: true,
  isArray: (_name, _path, _isLeaf, isAttribute) => !isAttribute,
});

type RawNode = Record<string, unknown>;

/** Read-only view on a parsed element. Element names are local names (prefix removed). */
export class XmlNode {
  constructor(private readonly raw: RawNode) {}

  children(name: string): XmlNode[] {
    const value = this.raw[name];
    return Array.isArray(value)
      ? value
          .filter((entry): entry is RawNode => typeof entry === 'object' && entry !== null)
          .map((entry) => new XmlNode(entry))
      : [];
  }

  child(name: string): XmlNode | undefined {
    return this.children(name)[0];
  }

  /** Follows a path of element names, taking the first match at each step. */
  at(...names: string[]): XmlNode | undefined {
    return names.reduce<XmlNode | undefined>((node, name) => node?.child(name), this);
  }

  /** Trimmed text content; `undefined` when the element has no text. */
  text(): string | undefined {
    return this.rawText()?.trim();
  }

  /**
   * Text content exactly as written. Needed where line breaks carry meaning,
   * e.g. the structured cash discount lines in the payment terms (BR-DE-18).
   */
  rawText(): string | undefined {
    const value = this.raw[TEXT_KEY];
    return typeof value === 'string' && value.trim() !== '' ? value : undefined;
  }

  /** Text of the first element at the given path. */
  textAt(...names: string[]): string | undefined {
    return this.at(...names)?.text();
  }

  attribute(name: string): string | undefined {
    const value = this.raw[`${ATTRIBUTE_PREFIX}${name}`];
    return typeof value === 'string' && value !== '' ? value : undefined;
  }
}

export interface XmlRoot {
  /** Local name of the root element, e.g. "Invoice" or "CrossIndustryInvoice". */
  name: string;
  /** Namespace URI of the root element, if declared. */
  namespace: string | undefined;
}

const PROLOG = /^\uFEFF?\s*(?:<\?[\s\S]*?\?>\s*|<!--[\s\S]*?-->\s*)*/;
const START_TAG = /^<(?:([A-Za-z_][\w.-]*):)?([A-Za-z_][\w.-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/;

/** Finds the root element and its namespace without parsing the whole document. */
export function inspectRoot(xml: string): XmlRoot | undefined {
  const match = START_TAG.exec(xml.replace(PROLOG, ''));
  if (!match) {
    return undefined;
  }
  const [, prefix, name, attributes] = match;
  const declaration = prefix ? `xmlns:${prefix}` : 'xmlns';
  const namespace = new RegExp(`(?:^|\\s)${declaration}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(
    attributes ?? '',
  );
  return { name: name as string, namespace: namespace?.[1] ?? namespace?.[2] };
}

/**
 * Documents with a DOCTYPE are refused, which rules out entity expansion and
 * external entity attacks; e-invoices never need one.
 */
function assertNoDoctype(xml: string): void {
  if (/<!DOCTYPE/i.test(xml)) {
    throw new XmlReadError('XML documents with a DOCTYPE are not accepted');
  }
}

/** Parses untrusted XML after checking that it is well-formed and has no DOCTYPE. */
export function parseXml(xml: string): { root: XmlRoot; node: XmlNode } {
  assertNoDoctype(xml);
  const root = inspectRoot(xml);
  if (!root) {
    throw new XmlReadError('Not an XML document');
  }
  const validity = XMLValidator.validate(xml);
  if (validity !== true) {
    throw new XmlReadError(`Malformed XML at line ${validity.err.line}: ${validity.err.msg}`);
  }
  let parsed: RawNode;
  try {
    parsed = parser.parse(xml) as RawNode;
  } catch (error) {
    throw new XmlReadError(`Malformed XML: ${error instanceof Error ? error.message : 'unknown'}`);
  }
  const node = new XmlNode(parsed).child(root.name);
  if (!node) {
    throw new XmlReadError('Malformed XML: root element not found');
  }
  return { root, node };
}

/** Decodes file bytes to text, honouring a BOM or the encoding named in the XML declaration. */
export function decodeXml(input: Uint8Array | string): string {
  if (typeof input === 'string') {
    const text = input.replace(/^\uFEFF/, '');
    assertNoDoctype(text);
    return text;
  }
  const head = new TextDecoder('latin1').decode(input.subarray(0, 200));
  const declared = /^\s*<\?xml[^>]*encoding\s*=\s*["']([^"']+)["']/i.exec(head)?.[1];
  let decoder: InstanceType<typeof TextDecoder>;
  try {
    decoder = new TextDecoder(declared ?? 'utf-8');
  } catch {
    decoder = new TextDecoder('utf-8');
  }
  const text = decoder.decode(input).replace(/^\uFEFF/, '');
  assertNoDoctype(text);
  return text;
}
