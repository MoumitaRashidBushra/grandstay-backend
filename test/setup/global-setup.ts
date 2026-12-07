import { execSync } from 'node:child_process';

import { PrismaClient } from '@prisma/client';

// Jest runs this file through Node's TypeScript loader, which does not apply
// the .js -> .ts module map used for the rest of the suite.
const { loadTestEnvironment } = await import(
  new URL('./load-test-env.ts', import.meta.url).href
);

// Runs once before the API suite: confines migrations to the isolated test schema.
export default async function globalSetup(): Promise<void> {
  loadTestEnvironment();

  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      'DATABASE_URL is not set. Add it to .env or export it before running API tests.',
    );
  }

  const parsedUrl = new URL(url);
  const dbName = decodeURIComponent(parsedUrl.pathname.slice(1));
  const schema = parsedUrl.searchParams.get('schema');

  if (
    process.env.NODE_ENV !== 'test' ||
    (dbName !== 'grandstay_db' && !dbName.endsWith('_test')) ||
    schema !== 'grandstay_test'
  ) {
    throw new Error(
      `Refusing to run API tests: NODE_ENV must be "test", database must be grandstay_db or end in "_test", and schema must be "grandstay_test" (got NODE_ENV=${process.env.NODE_ENV}, database=${dbName}, schema=${schema}).`,
    );
  }

  // Create the isolated test schema without touching the public schema.
  const publicSchemaUrl = new URL(url);
  publicSchemaUrl.searchParams.set('schema', 'public');

  const setupClient = new PrismaClient({
    datasources: { db: { url: publicSchemaUrl.toString() } },
  });

  try {
    await setupClient.$executeRawUnsafe(
      'CREATE SCHEMA IF NOT EXISTS "grandstay_test"',
    );
  } finally {
    await setupClient.$disconnect();
  }

  // Apply migrations to the isolated test schema.
  execSync('npx prisma migrate deploy', {
    stdio: 'inherit',
    env: process.env,
  });
}
