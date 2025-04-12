import { decimalForInput, formatDecimal, formatMoney, parseDecimalInput } from './format';

describe('formatMoney', () => {
  it('formats cents with German and British conventions', () => {
    expect(formatMoney(123456, 'EUR', 'de').replace(/\s/g, ' ')).toBe('1.234,56 €');
    expect(formatMoney(123456, 'EUR', 'en')).toBe('€1,234.56');
    expect(formatMoney(-5, 'EUR', 'de').replace(/\s/g, ' ')).toBe('-0,05 €');
    expect(formatMoney(null)).toBe('–');
  });

  it('stays exact for amounts beyond float precision', () => {
    expect(formatMoney(9_007_199_254_740_991, 'EUR', 'en')).toBe('€90,071,992,547,409.91');
  });
});

describe('decimals', () => {
  it('formats decimal strings with all given digits', () => {
    expect(formatDecimal('1.115', 'de')).toBe('1,115');
    expect(formatDecimal('1234.5', 'en')).toBe('1,234.5');
  });

  it('parses user input in both locales', () => {
    expect(parseDecimalInput('1.234,56', 'de')).toBe('1234.56');
    expect(parseDecimalInput('1,5', 'de')).toBe('1.5');
    expect(parseDecimalInput('1,234.56', 'en')).toBe('1234.56');
    expect(parseDecimalInput('abc', 'de')).toBeNull();
    expect(parseDecimalInput('', 'de')).toBeNull();
    expect(decimalForInput('95.5', 'de')).toBe('95,5');
  });
});
