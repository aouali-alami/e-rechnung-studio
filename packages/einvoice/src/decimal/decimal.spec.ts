import { Decimal, DecimalError } from './decimal';

const d = (text: string): Decimal => Decimal.parse(text);

describe('Decimal', () => {
  describe('parse', () => {
    it.each([
      ['0', '0'],
      ['12', '12'],
      ['12.50', '12.50'],
      ['-0.05', '-0.05'],
      ['+3.1', '3.1'],
      ['.5', '0.5'],
      ['5.', '5'],
      ['  7.25 ', '7.25'],
      ['0001.10', '1.10'],
    ])('parses %s', (input, expected) => {
      expect(d(input).toString()).toBe(expected);
    });

    it.each(['', 'abc', '1,5', '1e3', '1.2.3', '--1', '.', 'NaN', 'Infinity'])(
      'rejects %p',
      (input) => {
        expect(() => d(input)).toThrow(DecimalError);
      },
    );
  });

  describe('fromInteger / fromScaled', () => {
    it('accepts numbers and bigints', () => {
      expect(Decimal.fromInteger(42).toString()).toBe('42');
      expect(Decimal.fromInteger(-7n).toString()).toBe('-7');
    });

    it('rejects non-integers', () => {
      expect(() => Decimal.fromInteger(1.5)).toThrow(DecimalError);
      expect(() => Decimal.fromInteger(Number.MAX_SAFE_INTEGER + 2)).toThrow(DecimalError);
    });

    it('builds from a scaled coefficient', () => {
      expect(Decimal.fromScaled(1999n, 2).toString()).toBe('19.99');
      expect(() => Decimal.fromScaled(1n, -1)).toThrow(DecimalError);
      expect(() => Decimal.fromScaled(1n, 0.5)).toThrow(DecimalError);
    });
  });

  describe('arithmetic', () => {
    it('adds and subtracts across scales exactly', () => {
      expect(d('0.1').add(d('0.2')).toString()).toBe('0.3');
      expect(d('1.005').add(d('2')).toString()).toBe('3.005');
      expect(d('1').sub(d('0.01')).toString()).toBe('0.99');
      expect(d('0.3').sub(d('0.1')).equals(d('0.2'))).toBe(true);
    });

    it('multiplies exactly', () => {
      expect(d('1.15').mul(d('3')).toString()).toBe('3.45');
      expect(d('0.1').mul(d('0.1')).toString()).toBe('0.01');
      expect(d('-2.5').mul(d('4')).toString()).toBe('-10.0');
    });

    it('divides with rounding to the requested scale', () => {
      expect(d('1').div(d('3'), 2).toString()).toBe('0.33');
      expect(d('2').div(d('3'), 2).toString()).toBe('0.67');
      expect(d('10').div(d('4'), 0).toString()).toBe('3');
      expect(d('1').div(d('8'), 2).toString()).toBe('0.13');
      expect(d('-1').div(d('8'), 2).toString()).toBe('-0.13');
      expect(d('1').div(d('-8'), 2).toString()).toBe('-0.13');
      expect(d('0.000123').div(d('1'), 2).toString()).toBe('0.00');
      expect(d('123.456').div(d('0.001'), 0).toString()).toBe('123456');
    });

    it('refuses to divide by zero', () => {
      expect(() => d('1').div(d('0.00'), 2)).toThrow(DecimalError);
    });

    it('negates and takes absolute values', () => {
      expect(d('1.5').neg().toString()).toBe('-1.5');
      expect(d('-1.5').abs().toString()).toBe('1.5');
      expect(d('1.5').abs().toString()).toBe('1.5');
    });
  });

  describe('rounding (half away from zero)', () => {
    it.each([
      ['0.005', 2, '0.01'],
      ['0.0049', 2, '0.00'],
      ['-0.005', 2, '-0.01'],
      ['1.005', 2, '1.01'], // 1.005 * 100 is 100.49999… in binary floating point
      ['2.675', 2, '2.68'], // classic float failure: toFixed gives 2.67
      ['0.125', 2, '0.13'],
      ['-0.125', 2, '-0.13'],
      ['0.115', 2, '0.12'],
      ['2.5', 0, '3'],
      ['-2.5', 0, '-3'],
      ['2.4', 0, '2'],
      ['1.23', 5, '1.23'],
    ])('rounds %s to %i decimals as %s', (input, scale, expected) => {
      expect(d(input).round(scale).toString()).toBe(expected);
    });

    it('formats with a fixed number of decimals', () => {
      expect(d('19').toFixed(2)).toBe('19.00');
      expect(d('19.999').toFixed(2)).toBe('20.00');
      expect(d('-0.004').toFixed(2)).toBe('0.00');
    });

    it('returns scaled coefficients', () => {
      expect(d('19.5').toScaled(2)).toBe(1950n);
      expect(d('19.555').toScaled(2)).toBe(1956n);
    });
  });

  describe('comparison and normalisation', () => {
    it('compares values regardless of scale', () => {
      expect(d('1.0').compare(d('1'))).toBe(0);
      expect(d('1.01').compare(d('1.1'))).toBe(-1);
      expect(d('2').compare(d('1.99'))).toBe(1);
      expect(d('19.00').equals(d('19'))).toBe(true);
    });

    it('detects zero and sign', () => {
      expect(d('0.00').isZero()).toBe(true);
      expect(d('-0.01').isNegative()).toBe(true);
      expect(d('0').isNegative()).toBe(false);
    });

    it('strips trailing zeros', () => {
      expect(d('19.00').normalize().toString()).toBe('19');
      expect(d('0.50').normalize().toString()).toBe('0.5');
      expect(d('100').normalize().toString()).toBe('100');
      expect(d('0.00').normalize().toString()).toBe('0');
    });
  });

  it('handles values far beyond double precision', () => {
    const big = d('123456789012345678901234567890.123456789');
    expect(big.add(d('0.000000001')).toString()).toBe('123456789012345678901234567890.123456790');
  });
});
