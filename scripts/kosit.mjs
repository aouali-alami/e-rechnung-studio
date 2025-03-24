#!/usr/bin/env node
/**
 * Starts the KoSIT validator daemon from .tools/ without Docker (development and CI).
 * Uses the portable JRE in .tools/jre when present, otherwise `java` from PATH.
 *
 *   node scripts/kosit.mjs [port]     default port 8081, bound to 127.0.0.1
 *
 * Run `node scripts/fetch-tools.mjs` first (add --jre if no Java is installed).
 */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tools = join(root, '.tools');
const versions = JSON.parse(readFileSync(join(root, 'infra', 'versions.json'), 'utf8'));
const port = process.argv[2] ?? '8081';

function findJava() {
  const jreRoot = join(tools, 'jre');
  if (existsSync(jreRoot)) {
    const executable = process.platform === 'win32' ? 'java.exe' : 'java';
    for (const entry of readdirSync(jreRoot)) {
      for (const candidate of [
        join(jreRoot, entry, 'bin', executable),
        join(jreRoot, entry, 'Contents', 'Home', 'bin', executable),
      ]) {
        if (existsSync(candidate)) {
          return candidate;
        }
      }
    }
  }
  return 'java';
}

const jar = join(tools, versions.kosit.asset);
const configuration = join(tools, 'xrechnung-configuration');
if (!existsSync(jar) || !existsSync(configuration)) {
  console.error('Validator not found. Run: node scripts/fetch-tools.mjs');
  process.exit(1);
}

const child = spawn(
  findJava(),
  [
    // A capped heap keeps the daemon from taking a large share of the machine's memory.
    `-Xmx${process.env.KOSIT_MAX_HEAP ?? '768m'}`,
    '-jar',
    jar,
    '-s',
    join(configuration, 'scenarios.xml'),
    '-r',
    configuration,
    '-D',
    '-H',
    '127.0.0.1',
    '-P',
    port,
    '-G',
  ],
  { stdio: 'inherit' },
);
child.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill());
}
