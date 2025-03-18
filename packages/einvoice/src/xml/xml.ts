/**
 * Minimal XML tree and serialiser for the invoice writers.
 *
 * `leaf` and `el` return `undefined` when there is nothing to write, so optional
 * Business Terms never produce empty elements (which EN 16931 syntax rules forbid).
 */
export interface XmlElement {
  readonly name: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly children: ReadonlyArray<XmlElement> | string;
}

export type XmlAttributes = Record<string, string | undefined>;
export type XmlChild = XmlElement | undefined | ReadonlyArray<XmlChild>;

function flatten(children: ReadonlyArray<XmlChild>): XmlElement[] {
  return children.flatMap((child): XmlElement[] =>
    child === undefined ? [] : Array.isArray(child) ? flatten(child) : [child as XmlElement],
  );
}

function cleanAttributes(attributes: XmlAttributes | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(attributes ?? {})) {
    if (value !== undefined && value !== '') {
      result[key] = value;
    }
  }
  return result;
}

/** A text element; omitted when the value is missing or blank. */
export function leaf(
  name: string,
  value: string | undefined,
  attributes?: XmlAttributes,
): XmlElement | undefined {
  if (value === undefined || value.trim() === '') {
    return undefined;
  }
  return { name, attributes: cleanAttributes(attributes), children: value };
}

/** A container element; omitted when it would have no children. */
export function el(name: string, children: ReadonlyArray<XmlChild>): XmlElement | undefined {
  const present = flatten(children);
  return present.length === 0 ? undefined : { name, attributes: {}, children: present };
}

/** The root element; always written and carries the namespace declarations. */
export function root(
  name: string,
  namespaces: Record<string, string>,
  children: ReadonlyArray<XmlChild>,
): XmlElement {
  return {
    name,
    attributes: namespaces,
    children: flatten(children),
  };
}

// Characters that XML 1.0 does not allow at all, even escaped.
// eslint-disable-next-line no-control-regex
const INVALID_XML_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;

export function escapeText(value: string): string {
  return value
    .replace(INVALID_XML_CHARS, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function escapeAttribute(value: string): string {
  return escapeText(value).replace(/"/g, '&quot;').replace(/\n/g, '&#10;').replace(/\t/g, '&#9;');
}

function write(element: XmlElement, depth: number, lines: string[]): void {
  const indent = '  '.repeat(depth);
  const attributes = Object.entries(element.attributes)
    .map(([key, value]) => ` ${key}="${escapeAttribute(value)}"`)
    .join('');
  if (typeof element.children === 'string') {
    lines.push(
      `${indent}<${element.name}${attributes}>${escapeText(element.children)}</${element.name}>`,
    );
    return;
  }
  if (element.children.length === 0) {
    lines.push(`${indent}<${element.name}${attributes}/>`);
    return;
  }
  lines.push(`${indent}<${element.name}${attributes}>`);
  for (const child of element.children) {
    write(child, depth + 1, lines);
  }
  lines.push(`${indent}</${element.name}>`);
}

export function serializeXml(document: XmlElement): string {
  const lines = ['<?xml version="1.0" encoding="UTF-8"?>'];
  write(document, 0, lines);
  return `${lines.join('\n')}\n`;
}
