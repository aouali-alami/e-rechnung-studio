import { calculateInvoice, parseKositReport, toCii, toUbl } from '@erechnung/einvoice';
import { toCanonicalDraft } from './invoice-mapper';
import { taxCases } from './tax-cases.testing';

/**
 * The invoices the app itself produces (database rows -> canonical model -> XML)
 * must be accepted by the official KoSIT validator, for every tax case of the editor.
 */
const KOSIT_URL = process.env.KOSIT_URL ?? 'http://127.0.0.1:8081';

async function validate(xml: string) {
  const response = await fetch(KOSIT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/xml' },
    body: xml,
  });
  return parseKositReport(await response.text());
}

describe.each(Object.entries(taxCases))('app invoice %s', (_name, input) => {
  const invoice = calculateInvoice(toCanonicalDraft(input));

  it.each([
    ['UBL', toUbl],
    ['CII', toCii],
  ] as const)('is accepted by KoSIT as %s', async (_syntax, write) => {
    const result = await validate(write(invoice));
    expect({
      valid: result.valid,
      errors: result.errors.map((e) => e.ruleId),
      warnings: result.warnings.map((w) => w.ruleId),
    }).toEqual({
      valid: true,
      errors: [],
      warnings: [],
    });
  });
});
