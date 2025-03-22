/**
 * Integration tests against a real PostgreSQL (TEST_DATABASE_URL, owner) with the
 * application role (TEST_APP_DATABASE_URL). See test/README in the repository root.
 */
/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.int-spec.ts'],
  globalSetup: '<rootDir>/../../test/db-global-setup.js',
  testTimeout: 60000,
};
