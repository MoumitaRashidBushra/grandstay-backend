#!/usr/bin/env node
// Jest must start with --experimental-vm-modules. This package is ESM, and
// `npx jest` otherwise launches the Jest bin as CommonJS, so every suite fails
// before a test runs. npm links this file as the `jest` command.

const { spawnSync } = require('node:child_process');
const { existsSync } = require('node:fs');
const path = require('node:path');

const flag = '--experimental-vm-modules';
const jestBin = path.resolve(__dirname, '../node_modules/jest/bin/jest.js');

if (!existsSync(jestBin)) {
  console.error('Jest is not installed. Run npm install in grandstay-backend.');
  process.exit(1);
}

if (!process.execArgv.includes(flag)) {
  const result = spawnSync(
    process.execPath,
    [...process.execArgv, flag, jestBin, ...process.argv.slice(2)],
    { stdio: 'inherit' },
  );
  process.exit(result.status === null ? 1 : result.status);
}

require(jestBin);
