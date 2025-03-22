import { toCii } from '@erechnung/einvoice';
import { fixtures } from '@erechnung/einvoice/dist/testing/fixtures';
import type { Env } from '../config/env';
import { KositClient } from '../kosit/kosit.client';
import { renderInvoicePdf } from './invoice-pdf';
import { VeraPdfClient, ZugferdClient } from './sidecars';

/**
 * Phase 8 acceptance: for every tax case, the visual PDF passes veraPDF (PDF/A-3b), and the
 * ZUGFeRD PDF passes veraPDF and carries the unchanged CII XML, which the KoSIT validator accepts.
 * Needs the sidecars and the validator (see `npm run dev:services`).
 */
const env = {
  KOSIT_URL: process.env.KOSIT_URL ?? 'http://127.0.0.1:8081',
  ZUGFERD_URL: process.env.ZUGFERD_URL ?? 'http://127.0.0.1:8082',
  VERAPDF_URL: process.env.VERAPDF_URL ?? 'http://127.0.0.1:8083',
} as Env;
const zugferd = new ZugferdClient(env);
const verapdf = new VeraPdfClient(env);
const kosit = new KositClient(env);

describe.each(Object.keys(fixtures) as Array<keyof typeof fixtures>)('fixture %s', (name) => {
  const invoice = fixtures[name];

  it('renders a visual PDF that is PDF/A-3b', async () => {
    const pdf = await renderInvoicePdf(invoice);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(await verapdf.validate(pdf, '3b')).toMatchObject({ compliant: true, failedRules: [] });
  });

  it('produces a ZUGFeRD PDF that passes veraPDF and KoSIT', async () => {
    const cii = toCii(invoice);
    const pdf = await zugferd.combine(await renderInvoicePdf(invoice, { embeddedData: true }), cii);
    expect(await verapdf.validate(pdf, '3b')).toMatchObject({ compliant: true, failedRules: [] });

    const embedded = await zugferd.extract(pdf);
    if (!embedded) throw new Error('no embedded XML');
    expect(embedded.toString('utf8')).toBe(cii);
    const result = await kosit.validate(embedded);
    expect({ valid: result.valid, errors: result.errors, warnings: result.warnings }).toEqual({
      valid: true,
      errors: [],
      warnings: [],
    });
    expect(result.scenario).toBe('EN16931 XRechnung (CII)');
  });
});

it('reports that a plain PDF carries no invoice XML', async () => {
  expect(await zugferd.extract(await renderInvoicePdf(fixtures.standardRate))).toBeNull();
});
