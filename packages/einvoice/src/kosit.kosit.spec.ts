import { toCii } from './cii/write';
import { type FixtureName, fixtures } from './testing/fixtures';
import { validateWithKosit } from './testing/kosit';
import { toUbl } from './ubl/write';

/**
 * Every generated document must be accepted by the official KoSIT validator
 * with the XRechnung configuration. Requires a running daemon (KOSIT_URL).
 */
const names = Object.keys(fixtures) as FixtureName[];

describe.each(names)('fixture %s', (name) => {
  it('is accepted as XRechnung UBL', async () => {
    const result = await validateWithKosit(toUbl(fixtures[name]));
    expect({ messages: result.messages, accepted: result.accepted }).toEqual({
      messages: [],
      accepted: true,
    });
    expect(result.scenario).toMatch(/^EN16931 XRechnung \(UBL (Invoice|CreditNote)\)$/);
  });

  it('is accepted as XRechnung CII', async () => {
    const result = await validateWithKosit(toCii(fixtures[name]));
    expect({ messages: result.messages, accepted: result.accepted }).toEqual({
      messages: [],
      accepted: true,
    });
    expect(result.scenario).toBe('EN16931 XRechnung (CII)');
  });
});

/** The harness must be able to fail: broken documents have to be rejected with the right rule. */
describe('rejections', () => {
  const ruleIds = (messages: string[]): string[] => messages.map((m) => m.split(' ')[0] as string);

  it.each([
    ['UBL', toUbl],
    ['CII', toCii],
  ] as const)('rejects %s without a buyer reference (BR-DE-15)', async (_syntax, write) => {
    const result = await validateWithKosit(
      write({ ...fixtures.standardRate, buyerReference: undefined }),
    );
    expect(result.accepted).toBe(false);
    expect(ruleIds(result.messages)).toContain('BR-DE-15');
  });

  it.each([
    ['UBL', toUbl],
    ['CII', toCii],
  ] as const)('rejects %s with an inconsistent total (BR-CO-15)', async (_syntax, write) => {
    const invoice = fixtures.standardRate;
    const result = await validateWithKosit(
      write({
        ...invoice,
        totals: {
          ...invoice.totals,
          totalWithVat: {
            ...invoice.totals.totalWithVat,
            amount: invoice.totals.totalWithVat.amount + 1,
          },
        },
      }),
    );
    expect(result.accepted).toBe(false);
    expect(ruleIds(result.messages)).toContain('BR-CO-15');
  });

  it.each([
    ['UBL', toUbl],
    ['CII', toCii],
  ] as const)(
    'rejects %s reverse charge without a buyer VAT id (BR-AE-02)',
    async (_syntax, write) => {
      const invoice = fixtures.reverseCharge;
      const result = await validateWithKosit(
        write({ ...invoice, buyer: { ...invoice.buyer, vatId: undefined } }),
      );
      expect(result.accepted).toBe(false);
      expect(ruleIds(result.messages)).toContain('BR-AE-02');
    },
  );

  it('rejects text that is not an invoice', async () => {
    const result = await validateWithKosit('<nothing/>');
    expect(result.accepted).toBe(false);
  });
});
