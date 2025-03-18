import { Decimal } from '../decimal/decimal';
import {
  addMoney,
  formatMoney,
  money,
  MoneyError,
  moneyEquals,
  moneyFromDecimal,
  moneyToDecimal,
  negateMoney,
  parseMoney,
  subtractMoney,
  sumMoney,
  zeroMoney,
} from './money';

describe('Money', () => {
  it('holds integer minor units', () => {
    expect(money(1999, 'EUR')).toEqual({ amount: 1999, currency: 'EUR' });
  });

  it.each([0.5, 19.99, NaN, Infinity, Number.MAX_SAFE_INTEGER + 2])(
    'rejects the non-integer amount %p',
    (amount) => {
      expect(() => money(amount, 'EUR')).toThrow(MoneyError);
    },
  );

  it.each(['eur', 'EU', 'EURO', '', '€'])('rejects the currency code %p', (currency) => {
    expect(() => money(100, currency)).toThrow(MoneyError);
  });

  it('never produces a negative zero', () => {
    expect(Object.is(negateMoney(zeroMoney('EUR')).amount, 0)).toBe(true);
    expect(Object.is(money(-0, 'EUR').amount, 0)).toBe(true);
  });

  it('adds, subtracts, negates and sums', () => {
    const a = money(1050, 'EUR');
    const b = money(275, 'EUR');
    expect(addMoney(a, b)).toEqual(money(1325, 'EUR'));
    expect(subtractMoney(b, a)).toEqual(money(-775, 'EUR'));
    expect(negateMoney(a)).toEqual(money(-1050, 'EUR'));
    expect(sumMoney([a, b, b], 'EUR')).toEqual(money(1600, 'EUR'));
    expect(sumMoney([], 'EUR')).toEqual(money(0, 'EUR'));
  });

  it('adds 0.10 + 0.20 to exactly 0.30', () => {
    expect(addMoney(money(10, 'EUR'), money(20, 'EUR')).amount).toBe(30);
  });

  it('refuses to mix currencies', () => {
    expect(() => addMoney(money(1, 'EUR'), money(1, 'USD'))).toThrow(MoneyError);
    expect(() => subtractMoney(money(1, 'EUR'), money(1, 'CHF'))).toThrow(MoneyError);
    expect(() => sumMoney([money(1, 'USD')], 'EUR')).toThrow(MoneyError);
  });

  it('compares amount and currency', () => {
    expect(moneyEquals(money(1, 'EUR'), money(1, 'EUR'))).toBe(true);
    expect(moneyEquals(money(1, 'EUR'), money(2, 'EUR'))).toBe(false);
    expect(moneyEquals(money(1, 'EUR'), money(1, 'USD'))).toBe(false);
  });

  describe('conversion', () => {
    it('rounds decimals half away from zero', () => {
      expect(moneyFromDecimal(Decimal.parse('0.005'), 'EUR').amount).toBe(1);
      expect(moneyFromDecimal(Decimal.parse('-0.005'), 'EUR').amount).toBe(-1);
      expect(moneyFromDecimal(Decimal.parse('2.675'), 'EUR').amount).toBe(268);
      expect(moneyFromDecimal(Decimal.parse('12'), 'EUR').amount).toBe(1200);
    });

    it('rejects amounts outside the safe integer range', () => {
      expect(() => moneyFromDecimal(Decimal.parse('99999999999999999'), 'EUR')).toThrow(MoneyError);
      expect(() => moneyFromDecimal(Decimal.parse('-99999999999999999'), 'EUR')).toThrow(
        MoneyError,
      );
    });

    it('converts back to a decimal', () => {
      expect(moneyToDecimal(money(-5, 'EUR')).toString()).toBe('-0.05');
    });
  });

  describe('parse and format', () => {
    it.each([
      ['1234.50', 123450],
      ['1234.5', 123450],
      ['1234', 123400],
      ['-0.01', -1],
      ['0.10000', 10],
    ])('parses %s', (text, expected) => {
      expect(parseMoney(text, 'EUR').amount).toBe(expected);
    });

    it('rejects more than two significant decimals instead of rounding', () => {
      expect(() => parseMoney('1.005', 'EUR')).toThrow(MoneyError);
    });

    it.each([
      [123450, '1234.50'],
      [5, '0.05'],
      [-5, '-0.05'],
      [0, '0.00'],
      [100, '1.00'],
    ])('formats %i as %s', (amount, expected) => {
      expect(formatMoney(money(amount, 'EUR'))).toBe(expected);
    });
  });
});
