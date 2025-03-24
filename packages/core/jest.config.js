/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.spec.ts'],
  // *.int-spec.ts need PostgreSQL and run via `npm run test:int`.
  testPathIgnorePatterns: ['/node_modules/', 'int-spec', 'services-spec'],
};
