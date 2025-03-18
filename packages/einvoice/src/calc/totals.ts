import { Decimal } from '../decimal/decimal';
import type {
  DocumentAllowanceCharge,
  DocumentTotals,
  Invoice,
  InvoiceDraft,
  InvoiceLine,
  InvoiceLineDraft,
  VatBreakdown,
  VatCategoryCode,
} from '../model/invoice';
import {
  addMoney,
  type CurrencyCode,
  type Money,
  moneyFromDecimal,
  moneyToDecimal,
  subtractMoney,
  sumMoney,
  zeroMoney,
} from '../money/money';

export class CalculationError extends Error {
  constructor(
    message: string,
    /** Canonical model path of the offending value, e.g. `lines.2.price.baseQuantity`. */
    readonly path: string,
  ) {
    super(message);
    this.name = 'CalculationError';
  }
}

/**
 * Categories whose VAT category tax amount (BT-117) is always zero
 * (BR-Z-09, BR-E-09, BR-AE-09, BR-IC-09, BR-G-09, BR-O-09).
 */
const ZERO_TAX_CATEGORIES: ReadonlySet<VatCategoryCode> = new Set(['Z', 'E', 'AE', 'K', 'G', 'O']);

const HUNDRED = Decimal.fromInteger(100);

function parseDecimal(text: string, path: string): Decimal {
  try {
    return Decimal.parse(text);
  } catch {
    throw new CalculationError(`Not a decimal number: "${text}"`, path);
  }
}

function assertCurrency(amount: Money, currency: CurrencyCode, path: string): void {
  if (amount.currency !== currency) {
    throw new CalculationError(
      `Amount is in ${amount.currency} but the invoice currency is ${currency}`,
      path,
    );
  }
}

/**
 * Invoice line net amount (BT-131):
 * item net price (BT-146) x invoiced quantity (BT-129) / price base quantity (BT-149),
 * rounded to two decimals, plus line charges (BT-141) minus line allowances (BT-136).
 */
export function calculateLineNetAmount(
  line: InvoiceLineDraft,
  currency: CurrencyCode,
  path = 'line',
): Money {
  const quantity = parseDecimal(line.quantity, `${path}.quantity`);
  const netPrice = parseDecimal(line.price.netPrice, `${path}.price.netPrice`);
  const baseQuantity =
    line.price.baseQuantity === undefined
      ? Decimal.ONE
      : parseDecimal(line.price.baseQuantity, `${path}.price.baseQuantity`);
  if (baseQuantity.isZero()) {
    throw new CalculationError(
      'Price base quantity must not be zero',
      `${path}.price.baseQuantity`,
    );
  }

  // One division with one rounding step: no intermediate rounding of the unit price.
  let net = moneyFromDecimal(netPrice.mul(quantity).div(baseQuantity, 2), currency);

  line.charges.forEach((charge, index) => {
    assertCurrency(charge.amount, currency, `${path}.charges.${index}.amount`);
    net = addMoney(net, charge.amount);
  });
  line.allowances.forEach((allowance, index) => {
    assertCurrency(allowance.amount, currency, `${path}.allowances.${index}.amount`);
    net = subtractMoney(net, allowance.amount);
  });
  return net;
}

interface VatGroup {
  category: VatCategoryCode;
  rate: Decimal | undefined;
  taxable: Money;
}

function groupKey(category: VatCategoryCode, rate: Decimal | undefined): string {
  return `${category}|${rate === undefined ? '' : rate.normalize().toString()}`;
}

export interface CalculationResult {
  /** BT-131 per line, in line order. */
  lineNetAmounts: Money[];
  totals: DocumentTotals;
  vatBreakdown: VatBreakdown[];
}

/**
 * Calculates BG-22 (document totals) and BG-23 (VAT breakdown) following the
 * EN 16931 calculation rules:
 *
 * - BR-CO-10  BT-106 = sum of BT-131
 * - BR-CO-11  BT-107 = sum of BT-92
 * - BR-CO-12  BT-108 = sum of BT-99
 * - BR-CO-13  BT-109 = BT-106 - BT-107 + BT-108
 * - BR-S-08 and its per-category equivalents: BT-116 per (category, rate) =
 *   line net amounts - document allowances + document charges of that category and rate
 * - BR-CO-17  BT-117 = BT-116 x BT-119 / 100, rounded to two decimals, once per group
 * - BR-CO-14  BT-110 = sum of BT-117
 * - BR-CO-15  BT-112 = BT-109 + BT-110
 * - BR-CO-16  BT-115 = BT-112 - BT-113 + BT-114
 */
export function calculateTotals(draft: InvoiceDraft): CalculationResult {
  const currency = draft.currency;
  const groups = new Map<string, VatGroup>();

  const addToGroup = (
    category: VatCategoryCode,
    rateText: string | undefined,
    amount: Money,
    ratePath: string,
  ): void => {
    const rate = rateText === undefined ? undefined : parseDecimal(rateText, ratePath);
    if (rate?.isNegative()) {
      throw new CalculationError('VAT rate must not be negative', ratePath);
    }
    if (ZERO_TAX_CATEGORIES.has(category) && rate !== undefined && !rate.isZero()) {
      throw new CalculationError(
        `VAT category ${category} must have a rate of 0, got ${rate.toString()}`,
        ratePath,
      );
    }
    if (!ZERO_TAX_CATEGORIES.has(category) && rate === undefined) {
      throw new CalculationError(`VAT category ${category} requires a rate`, ratePath);
    }
    const key = groupKey(category, rate);
    const existing = groups.get(key);
    if (existing) {
      existing.taxable = addMoney(existing.taxable, amount);
    } else {
      groups.set(key, { category, rate, taxable: amount });
    }
  };

  const lineNetAmounts = draft.lines.map((line, index) => {
    const path = `lines.${index}`;
    const net = calculateLineNetAmount(line, currency, path);
    addToGroup(line.vat.category, line.vat.rate, net, `${path}.vat.rate`);
    return net;
  });

  const addDocumentLevel = (
    entries: readonly DocumentAllowanceCharge[],
    kind: 'allowances' | 'charges',
  ): Money => {
    entries.forEach((entry, index) => {
      const path = `${kind}.${index}`;
      assertCurrency(entry.amount, currency, `${path}.amount`);
      const signed =
        kind === 'allowances' ? subtractMoney(zeroMoney(currency), entry.amount) : entry.amount;
      addToGroup(entry.vatCategory, entry.vatRate, signed, `${path}.vatRate`);
    });
    return sumMoney(
      entries.map((entry) => entry.amount),
      currency,
    );
  };

  const lineNetTotal = sumMoney(lineNetAmounts, currency);
  const allowanceTotal = addDocumentLevel(draft.allowances, 'allowances');
  const chargeTotal = addDocumentLevel(draft.charges, 'charges');
  const totalWithoutVat = addMoney(subtractMoney(lineNetTotal, allowanceTotal), chargeTotal);

  const vatBreakdown: VatBreakdown[] = [...groups.values()].map((group) => {
    const taxAmount =
      group.rate === undefined || ZERO_TAX_CATEGORIES.has(group.category)
        ? zeroMoney(currency)
        : moneyFromDecimal(moneyToDecimal(group.taxable).mul(group.rate).div(HUNDRED, 2), currency);
    const exemption = draft.vatExemptions?.[group.category];
    return {
      taxableAmount: group.taxable,
      taxAmount,
      category: group.category,
      ...(group.rate !== undefined && { rate: group.rate.normalize().toString() }),
      ...(exemption?.reason !== undefined && { exemptionReason: exemption.reason }),
      ...(exemption?.reasonCode !== undefined && { exemptionReasonCode: exemption.reasonCode }),
    };
  });

  const vatTotal = sumMoney(
    vatBreakdown.map((entry) => entry.taxAmount),
    currency,
  );
  const totalWithVat = addMoney(totalWithoutVat, vatTotal);

  const { paidAmount, roundingAmount } = draft;
  if (paidAmount) assertCurrency(paidAmount, currency, 'paidAmount');
  if (roundingAmount) assertCurrency(roundingAmount, currency, 'roundingAmount');
  const amountDue = addMoney(
    subtractMoney(totalWithVat, paidAmount ?? zeroMoney(currency)),
    roundingAmount ?? zeroMoney(currency),
  );

  return {
    lineNetAmounts,
    vatBreakdown,
    totals: {
      lineNetTotal,
      // BT-107, BT-108, BT-113 and BT-114 are optional and only present when they apply.
      ...(draft.allowances.length > 0 && { allowanceTotal }),
      ...(draft.charges.length > 0 && { chargeTotal }),
      totalWithoutVat,
      vatTotal,
      ...(draft.vatTotalInAccountingCurrency !== undefined && {
        vatTotalInAccountingCurrency: draft.vatTotalInAccountingCurrency,
      }),
      totalWithVat,
      ...(paidAmount !== undefined && { paidAmount }),
      ...(roundingAmount !== undefined && { roundingAmount }),
      amountDue,
    },
  };
}

/** Turns a draft into a complete canonical invoice with calculated BT-131, BG-22 and BG-23. */
export function calculateInvoice(draft: InvoiceDraft): Invoice {
  const { lineNetAmounts, totals, vatBreakdown } = calculateTotals(draft);
  const {
    vatExemptions: _vatExemptions,
    paidAmount: _paidAmount,
    roundingAmount: _roundingAmount,
    vatTotalInAccountingCurrency: _vatTotalInAccountingCurrency,
    lines,
    ...header
  } = draft;
  return {
    ...header,
    lines: lines.map((line, index): InvoiceLine => ({
      ...line,
      netAmount: lineNetAmounts[index] as Money,
    })),
    totals,
    vatBreakdown,
  };
}
