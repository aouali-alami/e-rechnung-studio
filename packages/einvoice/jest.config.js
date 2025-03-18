/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  // *.kosit.spec.ts need the validator daemon and run via `npm run test:kosit`.
  testPathIgnorePatterns: ['/node_modules/', '\\.kosit\\.spec\\.ts$'],
  collectCoverageFrom: ['src/**/*.ts', '!src/**/*.spec.ts', '!src/testing/**', '!src/**/index.ts'],
  coverageThreshold: {
    // "global" covers the files without their own entry below (mappers, XML). Their uncovered
    // branches are fallbacks for absent optional elements; the full test-suite round trip in
    // roundtrip.kosit.spec.ts exercises them but is not part of this coverage run.
    global: { lines: 95, branches: 80, functions: 95, statements: 95 },
    // Money and calculation code must be covered completely.
    './src/calc/': { lines: 100, branches: 100, functions: 100, statements: 100 },
    './src/money/': { lines: 100, branches: 100, functions: 100, statements: 100 },
    './src/decimal/': { lines: 100, branches: 100, functions: 100, statements: 100 },
  },
};
