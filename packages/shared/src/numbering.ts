/**
 * Formats an invoice number from a pattern such as `RE-{YYYY}-{SEQ:5}`.
 * {YYYY} four-digit year, {YY} two-digit year, {MM} month, {SEQ:n} sequence padded to n digits.
 */
export function formatInvoiceNumber(
  pattern: string,
  date: { year: number; month: number },
  seq: number,
): string {
  if (!Number.isInteger(seq) || seq < 1) {
    throw new Error(`Invalid sequence number: ${seq}`);
  }
  return pattern
    .replace(/\{YYYY\}/g, String(date.year).padStart(4, '0'))
    .replace(/\{YY\}/g, String(date.year % 100).padStart(2, '0'))
    .replace(/\{MM\}/g, String(date.month).padStart(2, '0'))
    .replace(/\{SEQ(?::(\d{1,2}))?\}/g, (_match, width?: string) =>
      String(seq).padStart(width ? Number(width) : 1, '0'),
    );
}

/** Counter period: the year when numbers restart yearly, otherwise 0 (one endless series). */
export function numberingPeriod(resetsYearly: boolean, year: number): number {
  return resetsYearly ? year : 0;
}
