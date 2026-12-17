/** @type {import('jest').Config} */
// API unit tests. Nest packages are ESM. scripts/jest.cjs starts Node with
// --experimental-vm-modules, and package.json links that file as the jest bin
// so `npx jest` and `npm test` both use it.
//
// NFR-OPS-03 coverage gates, enforced by `npm run test:cov`:
// ≥ 60% lines, statements and functions overall.
// ≥ 80% on booking services. Availability and state-machine services get the
// same 80% gate when those files exist — Jest fails if a threshold matches
// nothing, so they are not listed yet.
// Branches are not gated: decorators compile to synthetic branches.
const critical = { lines: 80, statements: 80, functions: 80 };

module.exports = {
  testEnvironment: 'node',
  rootDir: '.',
  extensionsToTreatAsEsm: ['.ts'],
  moduleFileExtensions: ['ts', 'js', 'json'],
  moduleNameMapper: {
    // TypeScript ESM imports end in .js; load the .ts source instead.
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  transform: {
    '^.+\\.ts$': [
      'ts-jest',
      {
        useESM: true,
      },
    ],
  },
  testMatch: ['<rootDir>/src/**/*.spec.ts'],
  testPathIgnorePatterns: ['/node_modules/', '/dist/'],
  testTimeout: 60_000,
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/main.ts',
    '!src/**/*.module.ts',
    '!src/**/*.spec.ts',
    '!src/**/*.dto.ts',
    '!src/**/*.d.ts',
  ],
  coverageDirectory: '<rootDir>/coverage',
  coverageReporters: ['text-summary', 'text', 'lcov'],
  coverageThreshold: {
    global: {
      lines: 60,
      statements: 60,
      functions: 60,
    },
    './src/**/booking*.service.ts': critical,
  },
};
