#!/usr/bin/env node
/**
 * Starts every backing service natively, for machines without Docker:
 * PostgreSQL 16 (5433), Redis (6379), SeaweedFS S3 (9000), KoSIT validator (8081),
 * ZUGFeRD sidecar (8082) and veraPDF sidecar (8083). Ctrl+C stops all of them.
 *
 * Prerequisite once: `node scripts/fetch-tools.mjs --jre` (validator, configuration, Java)
 * plus the Mustang CLI and veraPDF in .tools (see docs/development.md).
 */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tools = join(root, '.tools');

function javaHome() {
  const jre = join(tools, 'jre');
  if (!existsSync(jre)) return undefined;
  const entry = readdirSync(jre).find((name) => existsSync(join(jre, name, 'bin')));
  return entry ? join(jre, entry) : undefined;
}

const home = javaHome();
const java = home ? join(home, 'bin', process.platform === 'win32' ? 'java.exe' : 'java') : 'java';
const javaEnv = home
  ? {
      JAVA_HOME: home,
      PATH: `${join(home, 'bin')}${process.platform === 'win32' ? ';' : ':'}${process.env.PATH}`,
    }
  : {};
const mustang = readdirSync(tools).find((name) => /^Mustang-CLI-.*\.jar$/.test(name));
const verapdf = join(tools, 'verapdf', process.platform === 'win32' ? 'verapdf.bat' : 'verapdf');

const services = [
  { name: 'postgres', args: [join(root, 'scripts', 'dev-db.mjs')] },
  {
    name: 'redis',
    args: [join(root, 'scripts', 'dev-redis.mjs')],
    skip: process.platform !== 'win32',
  },
  { name: 's3', args: [join(root, 'scripts', 'dev-s3.mjs')] },
  { name: 'kosit', args: [join(root, 'scripts', 'kosit.mjs')] },
  {
    name: 'zugferd',
    args: [join(root, 'infra', 'zugferd', 'server.mjs')],
    env: { JAVA: java, MUSTANG_JAR: mustang ? join(tools, mustang) : '', ...javaEnv },
    skip: !mustang,
  },
  {
    name: 'verapdf',
    args: [join(root, 'infra', 'verapdf', 'server.mjs')],
    env: { VERAPDF: verapdf, ...javaEnv },
    skip: !existsSync(verapdf),
  },
];

const children = [];
for (const service of services) {
  if (service.skip) {
    console.log(`[${service.name}] skipped (not installed)`);
    continue;
  }
  const child = spawn(process.execPath, service.args, {
    env: { ...process.env, ...service.env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const prefix = (chunk) =>
    String(chunk)
      .split(/\r?\n/)
      .filter((line) => line.trim())
      .forEach((line) => console.log(`[${service.name}] ${line.slice(0, 300)}`));
  child.stdout.on('data', prefix);
  child.stderr.on('data', prefix);
  child.on('exit', (code) => console.log(`[${service.name}] exited with ${code}`));
  children.push(child);
}

const stop = () => {
  for (const child of children) child.kill();
  setTimeout(() => process.exit(0), 1500);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
