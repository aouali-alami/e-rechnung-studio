import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { calculateInvoice } from '../calc/totals';
import { fixtureDrafts, fixtures } from '../testing/fixtures';
import { CATALOG, explainIssue } from './catalog';
import { prevalidate } from './prevalidate';
import { parseKositReport } from './report';

const report = (name: string): string =>
  readFileSync(join(__dirname, '__fixtures__', `report-${name}.xml`), 'utf8');

describe('parseKositReport', () => {
  it('reads an accepted report', () => {
    const result = parseKositReport(report('valid'));
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.scenario).toBe('EN16931 XRechnung (UBL Invoice)');
    expect(result.validatorVersion).toMatch(/^KoSIT Validator/);
  });

  it('reads rule violations with plain-language messages and field paths', () => {
    const result = parseKositReport(report('invalid'));
    expect(result.valid).toBe(false);
    const byRule = Object.fromEntries(result.errors.map((issue) => [issue.ruleId, issue]));
    expect(Object.keys(byRule)).toEqual(expect.arrayContaining(['BR-AE-02', 'BR-DE-15']));
    expect(byRule['BR-DE-15']).toMatchObject({
      severity: 'ERROR',
      field: 'buyerReference',
      message: {
        en: 'The buyer reference (Leitweg-ID for public authorities) is missing.',
        de: 'Die Käuferreferenz (bei Behörden die Leitweg-ID) fehlt.',
      },
    });
    expect(byRule['BR-DE-15']?.technicalMessage).toMatch(/^Das Element "Buyer reference"/);
    expect(byRule['BR-DE-15']?.location).toContain('Invoice');
    expect(byRule['BR-AE-02']?.field).toBe('buyer.vatId');
  });

  it('explains schema errors', () => {
    const result = parseKositReport(report('schema'));
    expect(result.valid).toBe(false);
    expect(result.errors[0]?.ruleId).toMatch(/^cvc-/);
    expect(result.errors[0]?.message.en).toMatch(/^The XML structure is not valid: /);
  });

  it('rejects documents that are not reports', () => {
    expect(() => parseKositReport('<html/>')).toThrow(/Not a KoSIT validation report/);
  });

  it('maps warning and information levels', () => {
    let count = 0;
    const xml = report('invalid').replace(
      /(<rep:message[^>]*?)level="error"/g,
      (_match, start: string) => {
        count += 1;
        return `${start}level="${count === 1 ? 'warning' : count === 2 ? 'information' : 'error'}"`;
      },
    );
    const result = parseKositReport(xml);
    expect(result.warnings).toHaveLength(1);
    expect(result.infos).toHaveLength(1);
  });
});

describe('explainIssue', () => {
  it('falls back to the technical message for unknown rules', () => {
    expect(explainIssue('BR-XX-99', 'Something went wrong')).toEqual({
      message: { en: 'Something went wrong', de: 'Something went wrong' },
    });
  });

  it('has an English and German text for every catalog entry', () => {
    for (const [ruleId, entry] of Object.entries(CATALOG)) {
      expect(entry.en.length).toBeGreaterThan(10);
      expect(entry.de.length).toBeGreaterThan(10);
      expect(entry.en).not.toBe(entry.de);
      expect(ruleId).toMatch(/^BR-/);
    }
  });
});

describe('prevalidate', () => {
  it.each(Object.keys(fixtures) as Array<keyof typeof fixtures>)(
    'finds nothing in the valid fixture %s',
    (name) => {
      expect(prevalidate(fixtures[name])).toEqual([]);
    },
  );

  const ruleIds = (draft: Parameters<typeof calculateInvoice>[0]): string[] =>
    prevalidate(calculateInvoice(draft)).map((issue) => issue.ruleId);

  it('reports a missing buyer reference with the field to highlight', () => {
    const issues = prevalidate(
      calculateInvoice({ ...fixtureDrafts.standardRate, buyerReference: ' ' }),
    );
    expect(issues).toEqual([
      expect.objectContaining({ ruleId: 'BR-DE-15', field: 'buyerReference', severity: 'ERROR' }),
    ]);
    expect(issues[0]?.message.de).toContain('Leitweg-ID');
  });

  it('reports incomplete seller and buyer master data', () => {
    const base = fixtureDrafts.standardRate;
    expect(
      ruleIds({
        ...base,
        seller: {
          ...base.seller,
          name: '',
          vatId: undefined,
          contact: undefined,
          address: { countryCode: 'DE' },
        },
        buyer: { ...base.buyer, name: '', address: { countryCode: '' } },
      }),
    ).toEqual([
      'BR-06',
      'BR-DE-3',
      'BR-DE-4',
      'BR-DE-5',
      'BR-DE-6',
      'BR-DE-7',
      'BR-DE-16',
      'BR-07',
      'BR-DE-8',
      'BR-DE-9',
      'BR-11',
    ]);
  });

  it('reports missing payment details', () => {
    const base = fixtureDrafts.standardRate;
    expect(ruleIds({ ...base, payment: undefined })).toEqual(['BR-DE-1']);
    expect(ruleIds({ ...base, payment: { meansCode: '58', creditTransfers: [] } })).toEqual([
      'BR-DE-23-a',
    ]);
  });

  it('reports missing lines, item names and negative prices', () => {
    const base = fixtureDrafts.standardRate;
    const [line] = base.lines;
    if (!line) throw new Error('fixture has no line');
    expect(ruleIds({ ...base, lines: [] })).toEqual(['BR-16']);
    expect(
      ruleIds({
        ...base,
        lines: [{ ...line, item: { ...line.item, name: '' }, price: { netPrice: '-1.00' } }],
      }),
    ).toEqual(expect.arrayContaining(['BR-25', 'BR-27']));
  });

  it('requires the customer VAT ID and a reason for reverse charge', () => {
    const base = fixtureDrafts.reverseCharge;
    expect(ruleIds({ ...base, buyer: { ...base.buyer, vatId: undefined } })).toEqual(['BR-AE-02']);
    expect(ruleIds({ ...base, vatExemptions: {} })).toEqual(['BR-AE-10']);
  });

  it('checks intra-community supplies', () => {
    const base = fixtureDrafts.intraCommunitySupply;
    expect(
      ruleIds({
        ...base,
        seller: { ...base.seller, vatId: undefined, taxRegistrationId: '1/2/3' },
        buyer: { ...base.buyer, vatId: undefined },
        delivery: undefined,
        vatExemptions: {},
      }),
    ).toEqual(['BR-IC-02', 'BR-IC-02', 'BR-IC-11', 'BR-IC-10']);
  });

  it('requires a reason for exempt amounts', () => {
    expect(ruleIds({ ...fixtureDrafts.smallBusiness, vatExemptions: {} })).toEqual(['BR-E-10']);
  });
});
