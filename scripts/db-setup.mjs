#!/usr/bin/env node
/**
 * Applies migrations as the database owner and enables the login of the application role.
 * The role itself is created by a migration; its password comes from APP_DB_PASSWORD so it
 * never appears in the repository.
 *
 *   node scripts/db-setup.mjs [databaseUrl]
 */
import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const databaseUrl = process.argv[2] ?? process.env.DATABASE_URL;
const appPassword = process.env.APP_DB_PASSWORD;
if (!databaseUrl || !appPassword) {
  console.error('DATABASE_URL and APP_DB_PASSWORD must be set');
  process.exit(1);
}

execSync('npx prisma migrate deploy', {
  cwd: join(root, 'packages', 'core'),
  stdio: 'inherit',
  env: { ...process.env, DATABASE_URL: databaseUrl },
});

const client = new pg.Client({ connectionString: databaseUrl });
await client.connect();
await client.query(`ALTER ROLE erechnung_app LOGIN PASSWORD '${appPassword.replace(/'/g, "''")}'`);
await client.end();
console.log('database ready: migrations applied, erechnung_app can log in');
