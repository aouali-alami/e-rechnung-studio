import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { de } from './de';
import { en } from './en';

type Tree = { [key: string]: string | Tree };

function keys(tree: Tree, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string' ? [`${prefix}${key}`] : keys(value, `${prefix}${key}.`),
  );
}

function sourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    if (statSync(path).isDirectory())
      return entry === 'gql' || entry === 'locales' ? [] : sourceFiles(path);
    return /\.tsx?$/.test(entry) && !entry.endsWith('.test.ts') ? [path] : [];
  });
}

describe('translations', () => {
  it('have the same keys in German and English', () => {
    expect(keys(de as Tree).sort()).toEqual(keys(en as Tree).sort());
  });

  it('contain every static key used in the code', () => {
    const available = new Set(keys(en as Tree).map((key) => key.replace(/_(one|other)$/, '')));
    const missing: string[] = [];
    for (const file of sourceFiles(join(__dirname, '..'))) {
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(
        /\bt\(\s*'([a-zA-Z0-9_.-]+)'|i18nKey="([a-zA-Z0-9_.]+)"/g,
      )) {
        const key = match[1] ?? match[2];
        if (key && !available.has(key)) missing.push(`${key} (${file})`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('do not leave German texts empty', () => {
    const values = (tree: Tree): string[] =>
      Object.values(tree).flatMap((value) => (typeof value === 'string' ? [value] : values(value)));
    for (const value of values(de as Tree)) expect(value.trim().length).toBeGreaterThan(0);
  });
});
