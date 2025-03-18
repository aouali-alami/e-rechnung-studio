/**
 * Exact fixed-point decimal for quantities, unit prices and percentages.
 *
 * Values are `coefficient / 10^scale` with a bigint coefficient, so no binary
 * floating point is ever involved. Rounding is always "half away from zero"
 * (commercial rounding), which keeps a credit note the exact mirror of its invoice.
 */
export class DecimalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DecimalError';
  }
}

// xs:decimal lexical form: optional sign, digits with an optional fraction.
const DECIMAL_PATTERN = /^([+-])?(?:(\d+)(?:\.(\d*))?|\.(\d+))$/;

function pow10(exponent: number): bigint {
  return 10n ** BigInt(exponent);
}

/** The caller guarantees a non-zero denominator. */
function divideRoundHalfAwayFromZero(numerator: bigint, denominator: bigint): bigint {
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  let quotient = n / d;
  if ((n % d) * 2n >= d) {
    quotient += 1n;
  }
  return negative ? -quotient : quotient;
}

export class Decimal {
  private constructor(
    readonly coefficient: bigint,
    readonly scale: number,
  ) {}

  static readonly ZERO = new Decimal(0n, 0);
  static readonly ONE = new Decimal(1n, 0);

  static parse(input: string): Decimal {
    const match = DECIMAL_PATTERN.exec(input.trim());
    if (!match) {
      throw new DecimalError(`Not a decimal number: "${input}"`);
    }
    const sign = match[1] === '-' ? -1n : 1n;
    const integerPart = match[2] ?? '0';
    const fractionPart = match[3] ?? match[4] ?? '';
    return new Decimal(sign * BigInt(integerPart + fractionPart), fractionPart.length);
  }

  static fromInteger(value: number | bigint): Decimal {
    if (typeof value === 'number' && !Number.isSafeInteger(value)) {
      throw new DecimalError(`Not a safe integer: ${value}`);
    }
    return new Decimal(BigInt(value), 0);
  }

  /** `coefficient / 10^scale`, e.g. `fromScaled(1999n, 2)` is 19.99. */
  static fromScaled(coefficient: bigint, scale: number): Decimal {
    if (!Number.isInteger(scale) || scale < 0) {
      throw new DecimalError(`Invalid scale: ${scale}`);
    }
    return new Decimal(coefficient, scale);
  }

  private rescale(scale: number): bigint {
    return this.coefficient * pow10(scale - this.scale);
  }

  add(other: Decimal): Decimal {
    const scale = Math.max(this.scale, other.scale);
    return new Decimal(this.rescale(scale) + other.rescale(scale), scale);
  }

  sub(other: Decimal): Decimal {
    return this.add(other.neg());
  }

  mul(other: Decimal): Decimal {
    return new Decimal(this.coefficient * other.coefficient, this.scale + other.scale);
  }

  /** Divides and rounds the result to `scale` decimals in one step. */
  div(other: Decimal, scale: number): Decimal {
    if (other.isZero()) {
      throw new DecimalError('Division by zero');
    }
    const shift = scale + other.scale - this.scale;
    const numerator = shift >= 0 ? this.coefficient * pow10(shift) : this.coefficient;
    const denominator = shift >= 0 ? other.coefficient : other.coefficient * pow10(-shift);
    return new Decimal(divideRoundHalfAwayFromZero(numerator, denominator), scale);
  }

  neg(): Decimal {
    return new Decimal(-this.coefficient, this.scale);
  }

  abs(): Decimal {
    return this.coefficient < 0n ? this.neg() : this;
  }

  /** Rounds to at most `scale` decimals; a value with fewer decimals is returned unchanged. */
  round(scale: number): Decimal {
    if (scale >= this.scale) {
      return this;
    }
    const rounded = divideRoundHalfAwayFromZero(this.coefficient, pow10(this.scale - scale));
    return new Decimal(rounded, scale);
  }

  /** Coefficient at exactly `scale` decimals, rounding if the value is more precise. */
  toScaled(scale: number): bigint {
    return scale >= this.scale ? this.rescale(scale) : this.round(scale).coefficient;
  }

  compare(other: Decimal): -1 | 0 | 1 {
    const scale = Math.max(this.scale, other.scale);
    const a = this.rescale(scale);
    const b = other.rescale(scale);
    return a < b ? -1 : a > b ? 1 : 0;
  }

  equals(other: Decimal): boolean {
    return this.compare(other) === 0;
  }

  isZero(): boolean {
    return this.coefficient === 0n;
  }

  isNegative(): boolean {
    return this.coefficient < 0n;
  }

  /** Removes trailing fraction zeros: 19.00 becomes 19, 0.50 becomes 0.5. */
  normalize(): Decimal {
    let coefficient = this.coefficient;
    let scale = this.scale;
    while (scale > 0 && coefficient % 10n === 0n) {
      coefficient /= 10n;
      scale -= 1;
    }
    return new Decimal(coefficient, scale);
  }

  /** Plain decimal notation with exactly `scale` fraction digits, e.g. "-0.05". */
  toString(): string {
    const negative = this.coefficient < 0n;
    const digits = (negative ? -this.coefficient : this.coefficient)
      .toString()
      .padStart(this.scale + 1, '0');
    const integerPart = digits.slice(0, digits.length - this.scale);
    const fractionPart = digits.slice(digits.length - this.scale);
    return `${negative ? '-' : ''}${integerPart}${this.scale > 0 ? `.${fractionPart}` : ''}`;
  }

  /** Rounded to `scale` decimals and padded with zeros, e.g. `toFixed(2)` of 19 is "19.00". */
  toFixed(scale: number): string {
    return new Decimal(this.toScaled(scale), scale).toString();
  }
}
