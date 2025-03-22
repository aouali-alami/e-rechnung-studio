#!/usr/bin/env node
/**
 * Resets the development database to a fresh demo state:
 * drops all data, re-applies the migrations and seeds the demo organization.
 * Refuses to run with NODE_ENV=production.
 *
 *   node scripts/demo-reset.mjs        (API and worker must be running for the seed)
 */
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

if (process.env.NODE_ENV === 'production') {
  console.error('demo-reset refuses to run in production');
  process.exit(1);
}
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL (owner) is required');
  process.exit(1);
}

const client = new pg.Client({ connectionString: databaseUrl });
await client.connect();
await client.query('DROP SCHEMA public CASCADE');
await client.query('CREATE SCHEMA public');
await client.query('GRANT USAGE ON SCHEMA public TO PUBLIC');
await client.end();
console.log('database emptied');

execFileSync(process.execPath, [join(root, 'scripts', 'db-setup.mjs')], {
  stdio: 'inherit',
  env: process.env,
});

const api = process.env.API_URL ?? 'http://localhost:3000';
for (let attempt = 0; attempt < 30; attempt += 1) {
  try {
    if ((await fetch(`${api}/health`)).ok) break;
  } catch {
    // API still starting
  }
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
execFileSync(process.execPath, [join(root, 'scripts', 'seed-demo.mjs'), api], { stdio: 'inherit' });
