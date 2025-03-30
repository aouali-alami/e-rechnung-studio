import { GraphQLError, GraphQLScalarType, Kind } from 'graphql';

/** Calendar date `YYYY-MM-DD` without time zone (invoice dates are plain dates). */
export const DateScalar = new GraphQLScalarType<string, string>({
  name: 'Date',
  description: 'Calendar date in ISO 8601 format, e.g. 2025-04-01',
  serialize: (value) => {
    if (value instanceof Date) return value.toISOString().slice(0, 10);
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    throw new GraphQLError('Date must be YYYY-MM-DD');
  },
  parseValue: (value) => {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    throw new GraphQLError('Date must be YYYY-MM-DD');
  },
  parseLiteral: (ast) => {
    if (ast.kind === Kind.STRING && /^\d{4}-\d{2}-\d{2}$/.test(ast.value)) return ast.value;
    throw new GraphQLError('Date must be YYYY-MM-DD');
  },
});

/** Point in time, ISO 8601 with time zone. */
export const DateTimeScalar = new GraphQLScalarType<Date, string>({
  name: 'DateTime',
  description: 'Point in time in ISO 8601 format with time zone',
  serialize: (value) => {
    const date = value instanceof Date ? value : new Date(String(value));
    if (Number.isNaN(date.getTime())) throw new GraphQLError('Invalid DateTime');
    return date.toISOString();
  },
  parseValue: (value) => new Date(String(value)),
  parseLiteral: (ast) => {
    if (ast.kind === Kind.STRING) return new Date(ast.value);
    throw new GraphQLError('DateTime must be a string');
  },
});

/**
 * Integer number of cents. GraphQL `Int` is 32-bit (about 21 million in currency units),
 * which is too small for invoice totals; `Cents` allows the full safe-integer range.
 */
export const CentsScalar = new GraphQLScalarType<number, number>({
  name: 'Cents',
  description: 'Amount in minor units (hundredths), as a JSON integer up to 2^53 - 1',
  serialize: (value) => {
    const number = typeof value === 'bigint' ? Number(value) : value;
    if (typeof number !== 'number' || !Number.isSafeInteger(number)) {
      throw new GraphQLError('Cents must be a safe integer');
    }
    return number;
  },
  parseValue: (value) => {
    if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
      throw new GraphQLError('Cents must be a safe integer');
    }
    return value;
  },
  parseLiteral: (ast) => {
    if (ast.kind === Kind.INT && Number.isSafeInteger(Number(ast.value))) return Number(ast.value);
    throw new GraphQLError('Cents must be a safe integer');
  },
});

const DECIMAL = /^-?\d+(\.\d+)?$/;

/** Exact decimal number as a string, for quantities, unit prices and rates. Never a float. */
export const DecimalScalar = new GraphQLScalarType<string, string>({
  name: 'Decimal',
  description: 'Exact decimal number as a string, e.g. "1.5" or "95.0000"',
  serialize: (value) => {
    const text = typeof value === 'object' && value !== null ? String(value) : String(value);
    if (!DECIMAL.test(text)) throw new GraphQLError(`Invalid Decimal: ${text}`);
    return text;
  },
  parseValue: (value) => {
    if (typeof value === 'string' && DECIMAL.test(value.trim())) return value.trim();
    throw new GraphQLError('Decimal must be a string like "12.50"');
  },
  parseLiteral: (ast) => {
    if (ast.kind === Kind.STRING && DECIMAL.test(ast.value.trim())) return ast.value.trim();
    throw new GraphQLError('Decimal must be a string like "12.50"');
  },
});
