import { XMLParser } from 'fast-xml-parser';
import { Decimal } from '../decimal/decimal';

/**
 * Test helper: flattens an XML document into a sorted list of "path=value"
 * entries (element text and attributes), so two documents can be compared
 * for lost or invented content independent of element order and formatting.
 */
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  textNodeName: '#text',
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  ignoreDeclaration: true,
  isArray: (_name, _path, _isLeaf, isAttribute) => !isAttribute,
});

const DECIMAL = /^[+-]?(\d+(\.\d*)?|\.\d+)$/;

function normalize(value: string, path: string): string {
  if (
    DECIMAL.test(value) &&
    !/(ID|Code|LineID|Name|Note|Content)$/.test(path.split('@')[0] ?? '')
  ) {
    return Decimal.parse(value).normalize().toString();
  }
  return value.replace(/\s+/g, ' ').trim();
}

function walk(node: unknown, path: string, out: string[]): void {
  if (typeof node === 'string') {
    if (node !== '') {
      out.push(`${path}=${normalize(node, path)}`);
    }
    return;
  }
  if (Array.isArray(node)) {
    for (const entry of node) {
      walk(entry, path, out);
    }
    return;
  }
  if (typeof node === 'object' && node !== null) {
    for (const [key, value] of Object.entries(node)) {
      if (key === '#text') {
        walk(value, path, out);
      } else if (key.startsWith('@')) {
        if (!key.startsWith('@xmlns') && key !== '@schemaLocation') {
          out.push(`${path}${key}=${normalize(String(value), `${path}${key}`)}`);
        }
      } else {
        walk(value, `${path}/${key}`, out);
      }
    }
  }
}

export function leaves(xml: string): string[] {
  const out: string[] = [];
  walk(parser.parse(xml), '', out);
  return out.sort();
}

/** Entries of `original` that are missing in `written`, and entries that were added. */
export function diffLeaves(original: string, written: string): { lost: string[]; added: string[] } {
  const remaining = new Map<string, number>();
  for (const leaf of leaves(written)) {
    remaining.set(leaf, (remaining.get(leaf) ?? 0) + 1);
  }
  const lost: string[] = [];
  for (const leaf of leaves(original)) {
    const count = remaining.get(leaf) ?? 0;
    if (count > 0) {
      remaining.set(leaf, count - 1);
    } else {
      lost.push(leaf);
    }
  }
  const added = [...remaining.entries()].flatMap(([leaf, count]) =>
    Array.from({ length: count }, () => leaf),
  );
  return { lost, added };
}
