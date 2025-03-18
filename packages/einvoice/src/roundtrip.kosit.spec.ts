import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fromCii } from './cii/read';
import { toCii } from './cii/write';
import { detectFormat } from './detect/detect';
import { validateWithKosit } from './testing/kosit';
import { diffLeaves } from './testing/leaves';
import { fromUbl } from './ubl/read';
import { toUbl } from './ubl/write';

/**
 * Round trip over the entire official XRechnung test suite:
 * parse -> canonical model -> write in the same syntax. The result must
 *  1. be accepted by the KoSIT validator, with no message the original does not have,
 *  2. parse back to the identical canonical invoice,
 *  3. contain every value of the original (apart from the documented differences below).
 */
const tools = join(__dirname, '..', '..', '..', '.tools');
const suite = join(tools, 'xrechnung-testsuite', 'instances');

/**
 * Differences between original and written document that do not change any Business Term.
 * Each entry is a path suffix and the reason it is tolerated.
 */
const TOLERATED: ReadonlyArray<readonly [RegExp, string]> = [
  [
    /PartyTaxScheme\/TaxScheme\/ID=/,
    'BT-32: the tax scheme id of a non-VAT registration is free text; it is written as "FC".',
  ],
  [
    /NetPriceProductTradePrice\/BasisQuantity(@unitCode)?=/,
    'BT-149: written on the net price even if the original only had it on the gross price.',
  ],
  [
    /DefinedTradeContact\/(PersonName|DepartmentName)=/,
    'BT-41/BT-56: a contact given as DepartmentName is written as PersonName.',
  ],
  [
    /PayeePartyCreditorFinancialAccount\/(IBANID|ProprietaryID)=/,
    'BT-84: an account id in IBAN format is written as IBANID.',
  ],
  [
    /IncludedSupplyChainTradeLineItem\/SpecifiedLineTradeSettlement\/ApplicableTradeTax\/ExemptionReason=/,
    'Not a Business Term: EN 16931 has no exemption reason on line level.',
  ],
  [
    /ApplicableTradeTax\/DueDateTypeCode=/,
    'BT-8: written on the first VAT breakdown, wherever the original had it.',
  ],
];

/**
 * Instances that use the XRechnung extension beyond the EN 16931 core, which the
 * canonical model does not cover. They are reported here instead of silently skipped.
 */
const UNSUPPORTED_EXTENSION: Readonly<Record<string, string>> = {
  'extension/04.01a-INVOICE_ubl.xml': 'sub invoice lines (BG-DEX-01)',
  'extension/04.02a-INVOICE_ubl.xml': 'sub invoice lines (BG-DEX-01)',
  'extension/04.03a-INVOICE_ubl.xml': 'sub invoice lines (BG-DEX-01)',
  'extension/04.04a-INVOICE_ubl.xml': 'sub invoice lines (BG-DEX-01)',
  'extension/05.01a-INVOICE_ubl.xml': 'third party payment (BG-DEX-09)',
};

function xmlFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    return statSync(path).isDirectory() ? xmlFiles(path) : path.endsWith('.xml') ? [path] : [];
  });
}

const files = existsSync(suite)
  ? xmlFiles(suite).map((path) => relative(suite, path).replace(/\\/g, '/'))
  : [];
const report: Record<string, unknown> = {};
const untolerated = (entries: string[]): string[] =>
  entries.filter((entry) => !TOLERATED.some(([pattern]) => pattern.test(entry)));
const severe = (messages: string[]): string[] =>
  messages
    .filter((message) => /\[(error|warning)\]/.test(message))
    .map((message) => message.split(' ').slice(0, 2).join(' '))
    .sort();

afterAll(() => {
  mkdirSync(tools, { recursive: true });
  writeFileSync(join(tools, 'roundtrip-report.json'), JSON.stringify(report, null, 2));
});

it('finds the official test suite', () => {
  expect(files.length).toBeGreaterThan(80);
});

describe.each(files.filter((file) => !(file in UNSUPPORTED_EXTENSION)))('%s', (file) => {
  const original = readFileSync(join(suite, file), 'utf8');
  const syntax = detectFormat(original);
  const read = syntax === 'CII' ? fromCii : fromUbl;
  const write = syntax === 'CII' ? toCii : toUbl;

  it('round-trips without loss and stays valid', async () => {
    expect(['UBL_INVOICE', 'UBL_CREDIT_NOTE', 'CII']).toContain(syntax);
    const invoice = read(original);
    const written = write(invoice);
    const [before, after] = await Promise.all([
      validateWithKosit(original),
      validateWithKosit(written),
    ]);
    const diff = diffLeaves(original, written);
    report[file] = { accepted: after.accepted, messages: after.messages, ...diff };

    expect(before.accepted).toBe(true);
    expect(after.accepted).toBe(true);
    expect(after.scenario).toBe(before.scenario);
    // No error or warning that the official instance does not produce itself.
    expect(severe(after.messages).filter((m) => !severe(before.messages).includes(m))).toEqual([]);
    // Reading our own output gives the same invoice again.
    expect(read(written)).toEqual(invoice);
    // Nothing of the original is lost and nothing is invented.
    expect({ lost: untolerated(diff.lost), added: untolerated(diff.added) }).toEqual({
      lost: [],
      added: [],
    });
  });
});

describe('XRechnung extension instances outside the supported model', () => {
  it.each(Object.entries(UNSUPPORTED_EXTENSION))('%s is read, but loses its %s', (file, _what) => {
    expect(files).toContain(file);
    const original = readFileSync(join(suite, file), 'utf8');
    const invoice = fromUbl(original);
    expect(invoice.process.specificationIdentifier).toContain('extension');
    expect(untolerated(diffLeaves(original, toUbl(invoice)).lost).length).toBeGreaterThan(0);
  });
});
