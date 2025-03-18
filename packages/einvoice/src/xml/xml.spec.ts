import { el, escapeAttribute, escapeText, leaf, root, serializeXml } from './xml';

describe('xml', () => {
  it('omits missing and blank leaves', () => {
    expect(leaf('a', undefined)).toBeUndefined();
    expect(leaf('a', '')).toBeUndefined();
    expect(leaf('a', '   ')).toBeUndefined();
    expect(leaf('a', '0')).toBeDefined();
  });

  it('omits containers without children', () => {
    expect(el('a', [undefined, leaf('b', undefined), []])).toBeUndefined();
    expect(el('a', [[leaf('b', '1'), undefined]])?.children).toHaveLength(1);
  });

  it('drops empty attributes', () => {
    expect(leaf('a', 'x', { keep: '1', gone: undefined, blank: '' })?.attributes).toEqual({
      keep: '1',
    });
  });

  it('escapes text and attributes', () => {
    expect(escapeText('Müller & Söhne <GmbH> "x"')).toBe('Müller &amp; Söhne &lt;GmbH&gt; "x"');
    expect(escapeAttribute('a"b\nc\td')).toBe('a&quot;b&#10;c&#9;d');
  });

  it('removes characters that XML 1.0 forbids', () => {
    expect(escapeText('a\u0000b\u0008c\u001Fd\tx\ny')).toBe('abcd\tx\ny');
  });

  it('serialises a document with declaration, namespaces and indentation', () => {
    const xml = serializeXml(
      root('r', { xmlns: 'urn:x', 'xmlns:p': 'urn:p' }, [
        leaf('p:a', 'Text & more', { id: '1' }),
        el('p:b', [leaf('p:c', '2')]),
        el('p:empty', []),
      ]),
    );
    expect(xml).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<r xmlns="urn:x" xmlns:p="urn:p">',
        '  <p:a id="1">Text &amp; more</p:a>',
        '  <p:b>',
        '    <p:c>2</p:c>',
        '  </p:b>',
        '</r>',
        '',
      ].join('\n'),
    );
  });

  it('writes an empty root as a self-closing element', () => {
    expect(serializeXml(root('r', {}, []))).toContain('<r/>');
  });
});
