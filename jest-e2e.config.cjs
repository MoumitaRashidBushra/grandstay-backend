const { coverageThreshold: _coverageThreshold, ...unit } = require('./jest.config.cjs');

// API suite: Jest + Supertest against a real PostgreSQL test database.
// Run with `npm run test:e2e`.
/** @type {import('jest').Config} */
module.exports = {
  ...unit,
  testMatch: ['<rootDir>/test/**/*.e2e-spec.ts'],
  setupFiles: [
    '<rootDir>/test/setup/load-env.ts',
    '<rootDir>/test/setup/preload-nest.ts',
  ],
  globalSetup: '<rootDir>/test/setup/global-setup.ts',
  // All suites share one database, so run the files one at a time.
  maxWorkers: 1,
  testTimeout: 30_000,
};
