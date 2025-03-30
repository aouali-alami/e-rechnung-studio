import { BadInputError } from './errors';

/**
 * Opaque keyset cursors for Relay-style pagination: base64url of "<ISO timestamp>|<uuid>".
 * Lists are ordered by (createdAt DESC, id DESC), which is stable under inserts.
 */
export interface CursorKey {
  createdAt: Date;
  id: string;
}

export function encodeCursor(key: CursorKey): string {
  return Buffer.from(`${key.createdAt.toISOString()}|${key.id}`).toString('base64url');
}

export function decodeCursor(cursor: string): CursorKey {
  const [timestamp, id] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  const createdAt = new Date(timestamp ?? '');
  if (!id || Number.isNaN(createdAt.getTime())) {
    throw new BadInputError('Invalid cursor');
  }
  return { createdAt, id };
}

/** Prisma `where` fragment for "after this cursor" in (createdAt DESC, id DESC) order. */
export function afterCursor(cursor: string | null | undefined, field = 'createdAt') {
  if (!cursor) {
    return {};
  }
  const key = decodeCursor(cursor);
  return {
    OR: [{ [field]: { lt: key.createdAt } }, { [field]: key.createdAt, id: { lt: key.id } }],
  };
}

export interface Page<T> {
  nodes: T[];
  hasNextPage: boolean;
  endCursor: string | null;
  startCursor: string | null;
  totalCount: number;
}

/** Fetch `first + 1` rows and cut, so hasNextPage needs no extra query. */
export function toPage<T extends { id: string; createdAt: Date }>(
  rows: T[],
  first: number,
  totalCount: number,
  cursorOf: (row: T) => CursorKey = (row) => row,
): Page<T> {
  const nodes = rows.slice(0, first);
  const last = nodes.at(-1);
  const head = nodes[0];
  return {
    nodes,
    hasNextPage: rows.length > first,
    endCursor: last ? encodeCursor(cursorOf(last)) : null,
    startCursor: head ? encodeCursor(cursorOf(head)) : null,
    totalCount,
  };
}

export function clampFirst(first: number | null | undefined, max = 100): number {
  if (first === null || first === undefined) return 20;
  if (!Number.isInteger(first) || first < 1) throw new BadInputError('`first` must be at least 1');
  return Math.min(first, max);
}
