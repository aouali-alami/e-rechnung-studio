/**
 * API integration tests against PostgreSQL (test database) and Redis.
 * Start the services first: `npm run dev:services` (or docker compose up).
 */
/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.int-spec.ts'],
  globalSetup: '<rootDir>/../../test/db-global-setup.js',
  setupFiles: ['<rootDir>/test/env.js'],
  testTimeout: 120000,
};
