#!/usr/bin/env node
/**
 * Runs Redis without Docker for local development on Windows, using the community
 * Windows build of the official Redis sources (https://github.com/redis-windows/redis-windows).
 * Downloads it into .tools/redis on first use. Docker Compose uses the official image instead.
 *
 *   node scripts/dev-redis.mjs
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION = '8.10.2';
const ASSET = `Redis-${VERSION}-Windows-x64-msys2.zip`;

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const directory = join(root, '.tools', 'redis');

function findServer(dir) {
  if (!existsSync(dir)) return undefined;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findServer(path);
      if (found) return found;
    } else if (entry.name === 'redis-server.exe') {
      return path;
    }
  }
  return undefined;
}

if (process.platform !== 'win32') {
  console.error('Use Docker Compose or your system Redis on this platform.');
  process.exit(1);
}

let server = findServer(directory);
if (!server) {
  mkdirSync(directory, { recursive: true });
  const archive = join(directory, ASSET);
  console.log(`downloading ${ASSET} …`);
  const response = await fetch(
    `https://github.com/redis-windows/redis-windows/releases/download/${VERSION}/${ASSET}`,
  );
  if (!response.ok) throw new Error(`download failed: HTTP ${response.status}`);
  writeFileSync(archive, Buffer.from(await response.arrayBuffer()));
  execFileSync(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), [
    '-xf',
    archive,
    '-C',
    directory,
  ]);
  server = findServer(directory);
}

const child = spawn(
  server,
  [
    '--port',
    process.env.REDIS_PORT ?? '6379',
    '--bind',
    '127.0.0.1',
    '--save',
    '',
    '--appendonly',
    'no',
    '--maxmemory',
    '256mb',
  ],
  { stdio: 'inherit' },
);
child.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill());
}
