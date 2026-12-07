import '@nestjs/common';

// @nestjs/throttler is CommonJS and require()s the ESM build of @nestjs/common.
// Jest treats that require as a cycle when the two are loaded together. Load
// @nestjs/common to completion first, then load throttler into the module cache.
await import('@nestjs/throttler');
