/** Tests that need a running KoSIT validator daemon (KOSIT_URL, default http://127.0.0.1:8081). */
/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.kosit.spec.ts'],
  testTimeout: 60000,
};
