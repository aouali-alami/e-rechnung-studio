import { format, parseISO } from 'date-fns';
import { de, enGB } from 'date-fns/locale';

export type AppLocale = 'de' | 'en';

const intlLocale = (locale: AppLocale) => (locale === 'de' ? 'de-DE' : 'en-GB');

/**
 * Formats integer cents without passing through a binary float: the amount is turned
 * into an exact decimal string first, which Intl.NumberFormat accepts as is.
 */
export function formatMoney(
  cents: number | null | undefined,
  currency = 'EUR',
  locale: AppLocale = 'de',
): string {
  if (cents === null || cents === undefined) return '–';
  const negative = cents < 0;
  const digits = String(Math.abs(cents)).padStart(3, '0');
  const decimal = `${negative ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
  return new Intl.NumberFormat(intlLocale(locale), { style: 'currency', currency }).format(
    decimal as `${number}`,
  );
}

/** Decimal strings ("1.5", "95.0000") with the locale's separators, keeping all given digits. */
export function formatDecimal(
  value: string | null | undefined,
  locale: AppLocale = 'de',
  minimumFractionDigits = 0,
): string {
  if (value === null || value === undefined || value === '') return '–';
  const fraction = value.split('.')[1]?.length ?? 0;
  return new Intl.NumberFormat(intlLocale(locale), {
    minimumFractionDigits: Math.max(minimumFractionDigits, 0),
    maximumFractionDigits: Math.max(fraction, minimumFractionDigits),
  }).format(value as `${number}`);
}

export function formatDate(
  iso: string | null | undefined,
  locale: AppLocale = 'de',
  pattern = 'P',
): string {
  if (!iso) return '–';
  return format(parseISO(iso), pattern, { locale: locale === 'de' ? de : enGB });
}

export function formatDateTime(iso: string | null | undefined, locale: AppLocale = 'de'): string {
  return formatDate(iso, locale, 'Pp');
}

/** Parses user input like "1.234,56" (de) or "1,234.56" (en) into a decimal string, or null. */
export function parseDecimalInput(input: string, locale: AppLocale = 'de'): string | null {
  const trimmed = input.trim().replace(/\s/g, '');
  if (trimmed === '') return null;
  const normalized =
    locale === 'de' ? trimmed.replace(/\./g, '').replace(',', '.') : trimmed.replace(/,/g, '');
  return /^-?\d+(\.\d+)?$/.test(normalized) ? normalized : null;
}

/** Shows a decimal string as the user would type it in the current locale. */
export function decimalForInput(
  value: string | null | undefined,
  locale: AppLocale = 'de',
): string {
  if (!value) return '';
  return locale === 'de' ? value.replace('.', ',') : value;
}

export const todayIso = () => new Date().toISOString().slice(0, 10);

export function addDaysIso(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
