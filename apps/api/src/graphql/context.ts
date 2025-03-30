import type { Actor } from '@erechnung/core';
import type { Request } from 'express';
import type { Loaders } from './loaders';

export type Locale = 'de' | 'en';

export interface GqlContext {
  req: Request & { actor?: Actor; userId?: string };
  loaders: Loaders;
  locale: Locale;
}

export function localeOf(header: string | undefined): Locale {
  return header?.toLowerCase().startsWith('en') ? 'en' : 'de';
}
