/** Tests against the KoSIT validator. */
/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.services-spec.ts'],
  testTimeout: 60000,
};
