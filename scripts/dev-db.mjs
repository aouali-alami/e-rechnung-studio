#!/usr/bin/env node
/**
 * Runs PostgreSQL 16 without Docker (development and tests on machines without containers).
 * Data lives in .tools/pgdata. Creates the databases `erechnung` and `erechnung_test`.
 *
 *   node scripts/dev-db.mjs        # starts and keeps running until Ctrl+C
 */
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const databaseDir = join(root, '.tools', 'pgdata');
const port = Number(process.env.PGPORT ?? 5433);

const pg = new EmbeddedPostgres({
  databaseDir,
  user: 'postgres',
  password: 'postgres',
  port,
  persistent: true,
  onLog: () => {},
});

if (!existsSync(join(databaseDir, 'PG_VERSION'))) {
  await pg.initialise();
}
await pg.start();
for (const name of ['erechnung', 'erechnung_test']) {
  try {
    await pg.createDatabase(name);
  } catch {
    // already exists
  }
}
console.log(`PostgreSQL 16 listening on localhost:${port} (data: .tools/pgdata)`);

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
