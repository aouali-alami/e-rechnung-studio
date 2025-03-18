import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { CATALOG } from './catalog';

/**
 * Every rule id in the catalog must exist in the pinned official validator
 * configuration, so the catalog can never explain a rule that does not exist.
 */
const configuration = join(__dirname, '..', '..', '..', '..', '.tools', 'xrechnung-configuration');

function files(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    return statSync(path).isDirectory() ? files(path) : path.endsWith('.xsl') ? [path] : [];
  });
}

it('only contains rule ids of the official rule sets', () => {
  const official = new Set<string>();
  for (const file of files(join(configuration, 'resources'))) {
    for (const match of readFileSync(file, 'utf8').matchAll(/id="(BR-[A-Za-z0-9-]+)"/g)) {
      official.add(match[1] as string);
    }
  }
  expect(official.size).toBeGreaterThan(200);
  expect(Object.keys(CATALOG).filter((ruleId) => !official.has(ruleId))).toEqual([]);
});
