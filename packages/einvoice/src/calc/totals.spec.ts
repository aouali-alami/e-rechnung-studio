import { Decimal } from '../decimal/decimal';
import type { InvoiceDraft, VatBreakdown } from '../model/invoice';
import { money, moneyToDecimal, sumMoney } from '../money/money';
import { documentLevel, draft, line } from '../testing/builders';
import {
  calculateInvoice,
  calculateLineNetAmount,
  calculateTotals,
  CalculationError,
} from './totals';

const eur = (cents: number) => money(cents, 'EUR');

/** Expected values in these tests are calculated by hand, in cents. */
describe('calculateLineNetAmount (BT-131)', () => {
  it('multiplies quantity and net price', () => {
    expect(calculateLineNetAmount(line({ quantity: '8', netPrice: '95.00' }), 'EUR')).toEqual(
      eur(76000),
    );
  });

  it.each([
    // quantity, net price, expected cents
    ['3', '0.335', 101], // 1.005 -> 1.01
    ['1.5', '0.33', 50], // 0.495 -> 0.50
    ['1', '0.004', 0], // 0.004 -> 0.00
    ['1', '0.005', 1], // 0.005 -> 0.01
    ['0.333', '9.99', 333], // 3.32667 -> 3.33
    ['7', '1.115', 781], // 7.805 -> 7.81
  ])('rounds %s x %s to two decimals once', (quantity, netPrice, cents) => {
    expect(calculateLineNetAmount(line({ quantity, netPrice }), 'EUR').amount).toBe(cents);
  });

  it('keeps unit prices with more than two decimals exact until the line total', () => {
    expect(calculateLineNetAmount(line({ quantity: '1000', netPrice: '0.0125' }), 'EUR')).toEqual(
      eur(1250),
    );
    // 333 x 0.0333 = 11.0889
    expect(calculateLineNetAmount(line({ quantity: '333', netPrice: '0.0333' }), 'EUR')).toEqual(
      eur(1109),
    );
  });

  it('applies the price base quantity (BT-149)', () => {
    // 49.90 per 100 pieces, 250 pieces = 124.75
    expect(
      calculateLineNetAmount(
        line({ quantity: '250', netPrice: '49.90', baseQuantity: '100' }),
        'EUR',
      ),
    ).toEqual(eur(12475));
    // 1.00 per 3: one piece is 0.33, two pieces are 0.67 (not 2 x 0.33)
    expect(
      calculateLineNetAmount(line({ quantity: '1', netPrice: '1.00', baseQuantity: '3' }), 'EUR')
        .amount,
    ).toBe(33);
    expect(
      calculateLineNetAmount(line({ quantity: '2', netPrice: '1.00', baseQuantity: '3' }), 'EUR')
        .amount,
    ).toBe(67);
  });

  it('adds line charges and subtracts line allowances', () => {
    // 10 x 10.00 = 100.00 - 5.00 + 2.50
    const result = calculateLineNetAmount(
      line({ quantity: '10', netPrice: '10.00', allowancesCents: [500], chargesCents: [250] }),
      'EUR',
    );
    expect(result).toEqual(eur(9750));
  });

  it('rounds negative quantities symmetrically', () => {
    expect(calculateLineNetAmount(line({ quantity: '-3', netPrice: '0.335' }), 'EUR').amount).toBe(
      -101,
    );
  });

  it('reports the model path of invalid input', () => {
    const expectPath = (candidate: Parameters<typeof calculateLineNetAmount>[0], path: string) => {
      try {
        calculateLineNetAmount(candidate, 'EUR', 'lines.0');
      } catch (error) {
        expect(error).toBeInstanceOf(CalculationError);
        expect((error as CalculationError).path).toBe(path);
        return;
      }
      throw new Error('expected a CalculationError');
    };
    expectPath(line({ quantity: 'eight' }), 'lines.0.quantity');
    expectPath(line({ netPrice: '9,50' }), 'lines.0.price.netPrice');
    expectPath(line({ baseQuantity: 'x' }), 'lines.0.price.baseQuantity');
    expectPath(line({ baseQuantity: '0' }), 'lines.0.price.baseQuantity');
    expectPath(line({ allowancesCents: [100], currency: 'USD' }), 'lines.0.allowances.0.amount');
    expectPath({ ...line(), charges: [{ amount: money(1, 'USD') }] }, 'lines.0.charges.0.amount');
  });

  it('uses a default path', () => {
    expect(() => calculateLineNetAmount(line({ quantity: '' }), 'EUR')).toThrow(/Not a decimal/);
  });
});

describe('calculateTotals (BG-22, BG-23)', () => {
  it('calculates a single standard-rated line', () => {
    const result = calculateTotals(draft({ lines: [line({ quantity: '8', netPrice: '95.00' })] }));
    expect(result.lineNetAmounts).toEqual([eur(76000)]);
    expect(result.totals).toEqual({
      lineNetTotal: eur(76000),
      totalWithoutVat: eur(76000),
      vatTotal: eur(14440),
      totalWithVat: eur(90440),
      amountDue: eur(90440),
    });
    expect(result.vatBreakdown).toEqual<VatBreakdown[]>([
      { taxableAmount: eur(76000), taxAmount: eur(14440), category: 'S', rate: '19' },
    ]);
  });

  it('breaks VAT down per rate for mixed 19 % and 7 % lines', () => {
    const result = calculateTotals(
      draft({
        lines: [
          line({ quantity: '3', netPrice: '19.99', rate: '19' }), // 59.97
          line({ quantity: '2', netPrice: '4.49', rate: '7' }), // 8.98
        ],
      }),
    );
    expect(result.vatBreakdown).toEqual<VatBreakdown[]>([
      { taxableAmount: eur(5997), taxAmount: eur(1139), category: 'S', rate: '19' }, // 11.3943
      { taxableAmount: eur(898), taxAmount: eur(63), category: 'S', rate: '7' }, // 0.6286
    ]);
    expect(result.totals.totalWithoutVat).toEqual(eur(6895));
    expect(result.totals.vatTotal).toEqual(eur(1202));
    expect(result.totals.totalWithVat).toEqual(eur(8097));
  });

  it('rounds VAT once per group, not per line (BR-CO-17)', () => {
    // 3 x 1.01 at 19 %: per line 3 x 0.19 = 0.57, per group 3.03 x 0.19 = 0.5757 -> 0.58
    const result = calculateTotals(
      draft({ lines: [1, 2, 3].map(() => line({ quantity: '1', netPrice: '1.01' })) }),
    );
    expect(result.vatBreakdown[0]?.taxAmount).toEqual(eur(58));
  });

  it.each([
    ['0.50', '19', 10], // 0.095 -> 0.10
    ['2.50', '7', 18], // 0.175 -> 0.18
    ['0.02', '19', 0], // 0.0038 -> 0.00
    ['0.03', '19', 1], // 0.0057 -> 0.01
    ['99.99', '19', 1900], // 18.9981 -> 19.00
    ['1.50', '5.5', 8], // 0.0825 -> 0.08 (fractional rate)
  ])('rounds VAT on %s at %s %% half up', (netPrice, rate, cents) => {
    const result = calculateTotals(draft({ lines: [line({ netPrice, rate })] }));
    expect(result.vatBreakdown[0]?.taxAmount.amount).toBe(cents);
  });

  it('groups rates that are written differently but equal', () => {
    const result = calculateTotals(
      draft({
        lines: [line({ rate: '19' }), line({ rate: '19.00' }), line({ rate: '7.0' })],
      }),
    );
    expect(result.vatBreakdown.map((entry) => [entry.rate, entry.taxableAmount.amount])).toEqual([
      ['19', 20000],
      ['7', 10000],
    ]);
  });

  it('applies document level allowances and charges to their VAT group', () => {
    const result = calculateTotals(
      draft({
        lines: [
          line({ quantity: '1', netPrice: '1000.00', rate: '19' }),
          line({ quantity: '1', netPrice: '500.00', rate: '7' }),
        ],
        allowances: [documentLevel(10000, 'S', '19')],
        charges: [documentLevel(2000, 'S', '7')],
      }),
    );
    expect(result.totals).toMatchObject({
      lineNetTotal: eur(150000), // BR-CO-10
      allowanceTotal: eur(10000), // BR-CO-11
      chargeTotal: eur(2000), // BR-CO-12
      totalWithoutVat: eur(142000), // BR-CO-13
      vatTotal: eur(20740), // BR-CO-14: 171.00 + 36.40
      totalWithVat: eur(162740), // BR-CO-15
      amountDue: eur(162740),
    });
    expect(result.vatBreakdown).toEqual<VatBreakdown[]>([
      { taxableAmount: eur(90000), taxAmount: eur(17100), category: 'S', rate: '19' },
      { taxableAmount: eur(52000), taxAmount: eur(3640), category: 'S', rate: '7' },
    ]);
  });

  it('opens a VAT group for a charge whose rate no line uses', () => {
    const result = calculateTotals(
      draft({ lines: [line({ netPrice: '100.00' })], charges: [documentLevel(1000, 'S', '7')] }),
    );
    expect(result.vatBreakdown).toEqual<VatBreakdown[]>([
      { taxableAmount: eur(10000), taxAmount: eur(1900), category: 'S', rate: '19' },
      { taxableAmount: eur(1000), taxAmount: eur(70), category: 'S', rate: '7' },
    ]);
  });

  it('lets an allowance exceed the lines of its group', () => {
    const result = calculateTotals(
      draft({ lines: [line({ netPrice: '10.00' })], allowances: [documentLevel(1500)] }),
    );
    expect(result.vatBreakdown[0]).toMatchObject({ taxableAmount: eur(-500), taxAmount: eur(-95) });
    expect(result.totals.totalWithVat).toEqual(eur(-595));
  });

  describe('tax cases without VAT', () => {
    it('reverse charge (AE) has zero tax and carries the exemption reason', () => {
      const result = calculateTotals(
        draft({
          lines: [line({ quantity: '10', netPrice: '150.00', category: 'AE' })],
          vatExemptions: { AE: { reason: 'Reverse charge', reasonCode: 'VATEX-EU-AE' } },
        }),
      );
      expect(result.vatBreakdown).toEqual<VatBreakdown[]>([
        {
          taxableAmount: eur(150000),
          taxAmount: eur(0),
          category: 'AE',
          rate: '0',
          exemptionReason: 'Reverse charge',
          exemptionReasonCode: 'VATEX-EU-AE',
        },
      ]);
      expect(result.totals.vatTotal).toEqual(eur(0));
      expect(result.totals.totalWithVat).toEqual(eur(150000));
    });

    it('intra-community supply (K) has zero tax', () => {
      const result = calculateTotals(
        draft({
          lines: [line({ netPrice: '2500.00', category: 'K' })],
          vatExemptions: { K: { reasonCode: 'VATEX-EU-IC' } },
        }),
      );
      expect(result.vatBreakdown).toEqual<VatBreakdown[]>([
        {
          taxableAmount: eur(250000),
          taxAmount: eur(0),
          category: 'K',
          rate: '0',
          exemptionReasonCode: 'VATEX-EU-IC',
        },
      ]);
    });

    it('exempt (E) has zero tax and carries the reason text only', () => {
      const result = calculateTotals(
        draft({
          lines: [line({ netPrice: '80.00', category: 'E' })],
          vatExemptions: { E: { reason: 'Steuerbefreiung' } },
        }),
      );
      expect(result.vatBreakdown).toEqual<VatBreakdown[]>([
        {
          taxableAmount: eur(8000),
          taxAmount: eur(0),
          category: 'E',
          rate: '0',
          exemptionReason: 'Steuerbefreiung',
        },
      ]);
    });

    it('not subject to VAT (O) may omit the rate', () => {
      const result = calculateTotals(
        draft({ lines: [line({ netPrice: '80.00', category: 'O', rate: undefined })] }),
      );
      expect(result.vatBreakdown).toEqual<VatBreakdown[]>([
        { taxableAmount: eur(8000), taxAmount: eur(0), category: 'O' },
      ]);
    });

    it('zero rated (Z) has zero tax', () => {
      const result = calculateTotals(draft({ lines: [line({ category: 'Z' })] }));
      expect(result.vatBreakdown[0]).toMatchObject({ taxAmount: eur(0), rate: '0' });
    });

    it('keeps categories apart on a mixed invoice', () => {
      const result = calculateTotals(
        draft({
          lines: [
            line({ netPrice: '100.00', category: 'S', rate: '19' }),
            line({ netPrice: '200.00', category: 'AE' }),
            line({ netPrice: '300.00', category: 'E' }),
          ],
          vatExemptions: { AE: { reason: 'Reverse charge' }, E: { reason: 'Exempt' } },
        }),
      );
      expect(
        result.vatBreakdown.map((e) => [e.category, e.taxableAmount.amount, e.taxAmount.amount]),
      ).toEqual([
        ['S', 10000, 1900],
        ['AE', 20000, 0],
        ['E', 30000, 0],
      ]);
      expect(result.vatBreakdown[0]).not.toHaveProperty('exemptionReason');
      expect(result.totals.totalWithVat).toEqual(eur(61900));
    });
  });

  it('subtracts the paid amount and adds the rounding amount (BR-CO-16)', () => {
    const result = calculateTotals(
      draft({
        lines: [line({ netPrice: '100.00' })],
        paidAmount: eur(5000),
        roundingAmount: eur(1),
      }),
    );
    expect(result.totals).toMatchObject({
      totalWithVat: eur(11900),
      paidAmount: eur(5000),
      roundingAmount: eur(1),
      amountDue: eur(6901),
    });
  });

  it('leaves out optional totals that do not apply (BT-107, BT-108, BT-113, BT-114)', () => {
    const { totals } = calculateTotals(draft());
    expect(totals).not.toHaveProperty('allowanceTotal');
    expect(totals).not.toHaveProperty('chargeTotal');
    expect(totals).not.toHaveProperty('paidAmount');
    expect(totals).not.toHaveProperty('roundingAmount');
    expect(calculateTotals(draft({ paidAmount: eur(0) })).totals.paidAmount).toEqual(eur(0));
  });

  it('passes the VAT total in accounting currency through (BT-111)', () => {
    const result = calculateTotals(
      draft({ vatAccountingCurrency: 'CHF', vatTotalInAccountingCurrency: money(1785, 'CHF') }),
    );
    expect(result.totals.vatTotalInAccountingCurrency).toEqual(money(1785, 'CHF'));
  });

  it('mirrors an invoice exactly when all quantities are negated', () => {
    const lines = [
      line({ quantity: '3', netPrice: '0.335', rate: '19' }),
      line({ quantity: '7', netPrice: '1.115', rate: '7' }),
      line({ quantity: '1.5', netPrice: '0.33', rate: '19' }),
    ];
    const positive = calculateTotals(draft({ lines }));
    const negative = calculateTotals(
      draft({ lines: lines.map((l) => ({ ...l, quantity: `-${l.quantity}` })) }),
    );
    expect(negative.totals.totalWithoutVat.amount).toBe(-positive.totals.totalWithoutVat.amount);
    expect(negative.totals.vatTotal).toEqual(eur(-(positive.totals.vatTotal?.amount ?? NaN)));
    expect(negative.totals.amountDue.amount).toBe(-positive.totals.amountDue.amount);
  });

  it('handles an invoice without lines', () => {
    const result = calculateTotals(draft({ lines: [] }));
    expect(result.vatBreakdown).toEqual([]);
    expect(result.totals.amountDue).toEqual(eur(0));
  });

  it('stays exact for very large amounts', () => {
    const result = calculateTotals(
      draft({ lines: [line({ quantity: '1000000', netPrice: '99999.99' })] }),
    );
    expect(result.totals.totalWithoutVat.amount).toBe(9_999_999_000_000);
    expect(result.totals.vatTotal).toEqual(eur(1_899_999_810_000));
    expect(result.totals.totalWithVat.amount).toBe(11_899_998_810_000);
  });

  it('works in other currencies', () => {
    const result = calculateTotals(
      draft({
        currency: 'CHF',
        lines: [line({ netPrice: '10.00', rate: '8.1', currency: 'CHF' })],
      }),
    );
    expect(result.totals.totalWithVat).toEqual(money(1081, 'CHF'));
  });

  describe('invalid input', () => {
    const expectPath = (candidate: InvoiceDraft, path: string) => {
      try {
        calculateTotals(candidate);
      } catch (error) {
        expect(error).toBeInstanceOf(CalculationError);
        expect((error as CalculationError).path).toBe(path);
        return;
      }
      throw new Error('expected a CalculationError');
    };

    it('rejects a non-zero rate on a zero-tax category', () => {
      expectPath(draft({ lines: [line({ category: 'AE', rate: '19' })] }), 'lines.0.vat.rate');
    });

    it('requires a rate for standard-rated lines', () => {
      expectPath(draft({ lines: [line({ category: 'S', rate: undefined })] }), 'lines.0.vat.rate');
    });

    it('rejects negative and malformed rates', () => {
      expectPath(draft({ lines: [line(), line({ rate: '-19' })] }), 'lines.1.vat.rate');
      expectPath(draft({ lines: [line({ rate: '19%' })] }), 'lines.0.vat.rate');
      expectPath(draft({ allowances: [documentLevel(100, 'S', 'x')] }), 'allowances.0.vatRate');
    });

    it('rejects amounts in a different currency', () => {
      expectPath(
        draft({ allowances: [documentLevel(100, 'S', '19', 'USD')] }),
        'allowances.0.amount',
      );
      expectPath(draft({ charges: [documentLevel(100, 'S', '19', 'USD')] }), 'charges.0.amount');
      expectPath(draft({ paidAmount: money(1, 'USD') }), 'paidAmount');
      expectPath(draft({ roundingAmount: money(1, 'USD') }), 'roundingAmount');
    });
  });

  it('satisfies the BR-CO identities for generated invoices', () => {
    // Small deterministic generator so failures are reproducible.
    let seed = 20261001;
    const next = (max: number): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % max;
    };
    const rates = ['19', '7', '0'];

    for (let run = 0; run < 300; run += 1) {
      const lines = Array.from({ length: 1 + next(8) }, () =>
        line({
          quantity: `${next(50) - 5}.${next(1000)}`,
          netPrice: `${next(500)}.${String(next(10000)).padStart(4, '0')}`,
          baseQuantity: String(1 + next(3)),
          rate: rates[next(3)],
          allowancesCents: next(4) === 0 ? [next(500)] : [],
          chargesCents: next(4) === 0 ? [next(500)] : [],
        }),
      );
      const input = draft({
        lines,
        allowances: next(3) === 0 ? [documentLevel(next(2000), 'S', rates[next(3)])] : [],
        charges: next(3) === 0 ? [documentLevel(next(2000), 'S', rates[next(3)])] : [],
        paidAmount: eur(next(1000)),
      });
      const { lineNetAmounts, totals, vatBreakdown } = calculateTotals(input);

      // BR-CO-10
      expect(totals.lineNetTotal).toEqual(sumMoney(lineNetAmounts, 'EUR'));
      // BR-CO-13
      expect(totals.totalWithoutVat.amount).toBe(
        totals.lineNetTotal.amount -
          (totals.allowanceTotal?.amount ?? 0) +
          (totals.chargeTotal?.amount ?? 0),
      );
      // Sum of BT-116 equals BT-109: nothing is lost between the groups.
      expect(vatBreakdown.reduce((sum, entry) => sum + entry.taxableAmount.amount, 0)).toBe(
        totals.totalWithoutVat.amount,
      );
      // BR-CO-17
      for (const entry of vatBreakdown) {
        const expected = moneyToDecimal(entry.taxableAmount)
          .mul(Decimal.parse(entry.rate ?? '0'))
          .div(Decimal.fromInteger(100), 2);
        expect(moneyToDecimal(entry.taxAmount).equals(expected)).toBe(true);
      }
      // BR-CO-14, BR-CO-15, BR-CO-16
      const vatTotal = totals.vatTotal?.amount ?? NaN;
      expect(vatTotal).toBe(vatBreakdown.reduce((sum, entry) => sum + entry.taxAmount.amount, 0));
      expect(totals.totalWithVat.amount).toBe(totals.totalWithoutVat.amount + vatTotal);
      expect(totals.amountDue.amount).toBe(
        totals.totalWithVat.amount -
          (totals.paidAmount?.amount ?? 0) +
          (totals.roundingAmount?.amount ?? 0),
      );
    }
  });
});

describe('calculateInvoice', () => {
  it('returns a complete invoice and drops the draft-only inputs', () => {
    const invoice = calculateInvoice(
      draft({
        lines: [line({ quantity: '2', netPrice: '50.00' }), line({ category: 'AE' })],
        vatExemptions: { AE: { reason: 'Reverse charge' } },
        paidAmount: eur(100),
        roundingAmount: eur(0),
        vatTotalInAccountingCurrency: eur(1900),
      }),
    );
    expect(invoice.lines.map((l) => l.netAmount)).toEqual([eur(10000), eur(10000)]);
    expect(invoice.totals.amountDue).toEqual(eur(21800));
    expect(invoice.vatBreakdown).toHaveLength(2);
    expect(invoice).not.toHaveProperty('vatExemptions');
    expect(invoice).not.toHaveProperty('paidAmount');
    expect(invoice).not.toHaveProperty('roundingAmount');
    expect(invoice).not.toHaveProperty('vatTotalInAccountingCurrency');
    expect(invoice.number).toBe('RE-2026-00001');
  });
});
