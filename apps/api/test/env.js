/** Test environment: the RLS-restricted app role on the test database. */
const { config } = require('dotenv');
const { join } = require('node:path');

config({ path: join(__dirname, '..', '..', '..', '.env') });
const owner =
  process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5433/erechnung_test';
const password = process.env.APP_DB_PASSWORD ?? 'erechnung_app_dev';
process.env.NODE_ENV = 'test';
process.env.TEST_DATABASE_URL = owner;
process.env.APP_DATABASE_URL =
  process.env.TEST_APP_DATABASE_URL ??
  owner.replace(/\/\/[^@]+@/, `//erechnung_app:${encodeURIComponent(password)}@`);
