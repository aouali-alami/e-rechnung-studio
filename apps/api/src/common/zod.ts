import type { z } from 'zod';
import { BadInputError } from './errors';

/** Parses input with a shared Zod schema and turns failures into field errors. */
export function parseInput<S extends z.ZodTypeAny>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new BadInputError(
      'The input is not valid',
      result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    );
  }
  return result.data;
}
