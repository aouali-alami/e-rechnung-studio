/** Database money columns are BIGINT; the app uses safe JS integers of cents. */
export function centsToNumber(value: bigint | null | undefined): number {
  if (value === null || value === undefined) {
    return 0;
  }
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new Error(`Amount out of range: ${value}`);
  }
  return Number(value);
}

export function centsToBigInt(value: number): bigint {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`Not an integer amount of cents: ${value}`);
  }
  return BigInt(value);
}
