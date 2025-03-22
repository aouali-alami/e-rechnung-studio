/** Tests against the KoSIT validator and the ZUGFeRD / veraPDF sidecars. */
/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.services-spec.ts'],
  testTimeout: 180000,
};
