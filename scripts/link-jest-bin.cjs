// npm links the Jest package's own bin, which starts Node without
// --experimental-vm-modules. Point the local `jest` command at scripts/jest.cjs
// after every install so `npx jest` uses the launcher.

const { unlinkSync, writeFileSync } = require('node:fs');
const path = require('node:path');

const binDir = path.resolve(__dirname, '../node_modules/.bin');
const shTarget = '../../scripts/jest.cjs';
const winTarget = '..\\..\\scripts\\jest.cjs';

// On Linux, npm's jest command is a symlink to jest/bin/jest.js. Writing
// the path directly would replace Jest itself. Remove the link first.
function writeCommand(name, contents, mode) {
  const dest = path.join(binDir, name);
  try {
    unlinkSync(dest);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  writeFileSync(dest, contents, mode === undefined ? undefined : { mode });
}

writeCommand(
  'jest',
  `#!/bin/sh
basedir=$(dirname "$(echo "$0" | sed -e 's,\\\\,/,g')")

case \`uname\` in
    *CYGWIN*|*MINGW*|*MSYS*)
        if command -v cygpath > /dev/null 2>&1; then
            basedir=\`cygpath -w "$basedir"\`
        fi
    ;;
esac

if [ -x "$basedir/node" ]; then
  exec "$basedir/node"  "$basedir/${shTarget}" "$@"
else
  exec node  "$basedir/${shTarget}" "$@"
fi
`,
  0o755,
);

writeCommand(
  'jest.cmd',
  `@ECHO off
GOTO start
:find_dp0
SET dp0=%~dp0
EXIT /b
:start
SETLOCAL
CALL :find_dp0

IF EXIST "%dp0%\\node.exe" (
  SET "_prog=%dp0%\\node.exe"
) ELSE (
  SET "_prog=node"
  SET PATHEXT=%PATHEXT:;.JS;=;%
)

endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\${winTarget}" %*
`,
);

writeCommand(
  'jest.ps1',
  `#!/usr/bin/env pwsh
$basedir=Split-Path $MyInvocation.MyCommand.Definition -Parent

$exe=""
if ($PSVersionTable.PSVersion -lt "6.0" -or $IsWindows) {
  $exe=".exe"
}
$ret=0
if (Test-Path "$basedir/node$exe") {
  if ($MyInvocation.ExpectingInput) {
    $input | & "$basedir/node$exe"  "$basedir/${winTarget}" $args
  } else {
    & "$basedir/node$exe"  "$basedir/${winTarget}" $args
  }
  $ret=$LASTEXITCODE
} else {
  if ($MyInvocation.ExpectingInput) {
    $input | & "node$exe"  "$basedir/${winTarget}" $args
  } else {
    & "node$exe"  "$basedir/${winTarget}" $args
  }
  $ret=$LASTEXITCODE
}
exit $ret
`,
);
