/**
 * Prepares the test database once per test run: applies all migrations as the owner
 * and enables the login of the RLS-restricted application role.
 */
const { execSync } = require('node:child_process');
const { join } = require('node:path');

module.exports = async () => {
  const owner =
    process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5433/erechnung_test';
  const password = process.env.APP_DB_PASSWORD ?? 'erechnung_app_dev';
  process.env.TEST_DATABASE_URL = owner;
  process.env.TEST_APP_DATABASE_URL =
    process.env.TEST_APP_DATABASE_URL ??
    owner.replace(/\/\/[^@]+@/, `//erechnung_app:${encodeURIComponent(password)}@`);
  execSync(`node ${join(__dirname, '..', 'scripts', 'db-setup.mjs')} "${owner}"`, {
    stdio: 'inherit',
    env: { ...process.env, APP_DB_PASSWORD: password },
  });
};
