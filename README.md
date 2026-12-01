# GitHub Action

[![Backend CI](https://github.com/MoumitaRashidBushra/grandstay-backend/actions/workflows/ci.yml/badge.svg)](https://github.com/MoumitaRashidBushra/grandstay-backend/actions/workflows/ci.yml)

<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

<p align="center">
  A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.
</p>

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

### Prerequisites

- Node.js 20+ and npm
- PostgreSQL 16+ running locally (the schema uses the `btree_gist` extension, which ships with the standard Postgres contrib package)
- Docker Desktop (recommended for local PostgreSQL setup)

### Install and configure

```bash
npm install
```

Create your environment file:

```powershell
Copy-Item .env.example .env
```

## Docker Compose setup (PostgreSQL)

This project runs its local database in Docker Compose using the service defined in `docker-compose.yml`.

The Postgres container automatically runs `docker/postgres/init.sql` on first startup, which creates the required `btree_gist` extension for the schema.

### 1. Configure environment variables

Create or update the root `.env` file with the database values:

```env
POSTGRES_DB=grandstay_db
POSTGRES_USER=postgres
POSTGRES_PASSWORD=change_me
POSTGRES_PORT=5432

DATABASE_URL=postgresql://postgres:change_me@localhost:5432/grandstay_db
DIRECT_URL=postgresql://postgres:change_me@localhost:5432/grandstay_db
```

Use the same database credentials in `DATABASE_URL` and `DIRECT_URL`.

### 2. Start the database container

```bash
docker compose up -d
```

Check the database status:

```bash
docker compose ps
```

To view logs:

```bash
docker compose logs -f postgres
```

To stop it:

```bash
docker compose down
```

The database is exposed on `localhost:5432`, persists in the Docker volume `grandstay_pgdata`, and is initialized by `docker/postgres/init.sql`.

### 3. Run Prisma migrations

After the PostgreSQL container is up, generate the Prisma client and apply migrations:

```bash
npx prisma generate
npx prisma migrate deploy
```

If you want demo data:

```bash
npx prisma db seed
```

### 4. Reset the database

Use this only for local development when you want a clean database state.

#### Full reset with Docker volume removal

```bash
docker compose down -v
docker compose up -d
npx prisma migrate reset
```

This removes the database volume, recreates the PostgreSQL container, and resets the schema and seed data.

#### Manual destructive reset

```bash
psql -U postgres -h localhost -d grandstay_db -f prisma/drop_all.sql
npx prisma migrate deploy
npx prisma db seed
```

## Run the backend locally

Once the PostgreSQL database is running and migrations are applied, start the NestJS application:

```bash
npm run start:dev
```

### Environment variables

Configure the following variables in your `.env` file:

| Variable            | Description                                                        | Example                                                       |
| ------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------- |
| `NODE_ENV`          | Runtime environment                                                | `development`                                                 |
| `PORT`              | HTTP port                                                          | `3000`                                                        |
| `POSTGRES_DB`       | PostgreSQL database name                                           | `grandstay_db`                                                |
| `POSTGRES_USER`     | PostgreSQL username                                                | `postgres`                                                    |
| `POSTGRES_PASSWORD` | PostgreSQL password                                                | `change_me`                                                   |
| `POSTGRES_PORT`     | PostgreSQL port                                                    | `5432`                                                        |
| `DATABASE_URL`      | PostgreSQL connection string used by Prisma                        | `postgresql://postgres:change_me@localhost:5432/grandstay_db` |
| `DIRECT_URL`        | Direct PostgreSQL connection string used for Prisma migrations     | `postgresql://postgres:change_me@localhost:5432/grandstay_db` |
| `JWT_ACCESS_SECRET` | Required signing secret for access tokens; use a long random value | `replace_with_a_long_random_secret`                           |
| `JWT_EXPIRES_IN`    | Access-token lifetime (`s`, `m`, `h`, or `d`)                      | `15m`                                                         |
| `CORS_ORIGIN`       | Browser frontend origin allowed by CORS                            | `http://localhost:5173`                                       |

For example, set `JWT_EXPIRES_IN=1d` to make access tokens expire after one day.

For deployment, configure the appropriate environment variables in the hosting platform. Never commit real secrets or environment files to Git.

## Database (Prisma)

The data layer uses [Prisma](https://www.prisma.io/) 5 with PostgreSQL. Files live in [prisma/](prisma/):

| File                   | Purpose                                                       |
| ---------------------- | ------------------------------------------------------------- |
| `prisma/schema.prisma` | Data model (users, rooms, bookings, payments, invoices, etc.) |
| `prisma/migrations/`   | SQL migration history (applied in order)                      |
| `prisma/seed.js`       | Development seed data                                         |
| `prisma/drop_all.sql`  | Destructive helper that drops every table (dev only)          |

See [docs/erd.md](docs/erd.md) and [docs/schema.md](docs/schema.md) for the ERD and schema documentation.

### 1. Generate the Prisma Client

```bash
npx prisma generate
```

This also runs automatically after `npm install` and `prisma migrate`, but run it manually whenever `schema.prisma` changes.

### 2. Run migrations

```bash
# development: apply pending migrations (creates the DB schema)
npx prisma migrate dev

# production / CI: apply existing migrations only, never creates new ones
npx prisma migrate deploy

# check which migrations are applied
npx prisma migrate status
```

To change the schema, edit `prisma/schema.prisma` and run:

```bash
npx prisma migrate dev --name describe_change
```

Then commit the generated folder under `prisma/migrations/`.

Constraints Prisma cannot express are added by hand-editing the migration SQL (see the notes at the bottom of `schema.prisma`).

### 3. Seed the database

```bash
npx prisma db seed
```

This runs `node prisma/seed.js` (configured under `"prisma"."seed"` in `package.json`). `migrate dev` also runs the seed automatically when it creates a fresh database or after a reset.

The seed script:

- is **development only** and **re-runnable**: it first **deletes all existing data** from every table, then re-creates it;
- is deterministic (seeded PRNG), so every run produces the same data;
- creates hotel settings, room categories (Standard, Deluxe, Suite), rooms, users and a spread of bookings with related records.

Seeded accounts (all use the password `Password@123`):

| Role         | Email                                                  |
| ------------ | ------------------------------------------------------ |
| ADMIN        | `admin@grandstay.example`                              |
| RECEPTIONIST | `reception1@grandstay.example`, `reception2@...`, etc. |
| CUSTOMER     | generated from names, e.g. `rahim.uddin@example.com`   |

The script prints a summary (room, user and booking counts) when it finishes.

> Never run the seed against a production database.

### Useful commands

```bash
# open Prisma Studio (browser GUI for the data)
npx prisma studio

# drop everything and re-apply all migrations, then seed
npx prisma migrate reset

# validate / format the schema
npx prisma validate
npx prisma format

# manually drop all tables (destructive, dev only)
psql -U USER -h localhost -d DBNAME -f prisma/drop_all.sql
```

### Quick start (fresh clone)

```bash
npm install
Copy-Item .env.example .env
npx prisma generate
npx prisma migrate deploy
npm run start:dev
```

### Troubleshooting

- **`P1001: Can't reach database server`**: check PostgreSQL is running and `DATABASE_URL` host, port and credentials are correct.
- **`P1003` / database does not exist**: create the database first (see above).
- **`extension "btree_gist" is not available`**: install the PostgreSQL contrib package, or use a role allowed to create extensions.
- **`@prisma/client did not initialize yet`**: run `npx prisma generate`.
- **Drift detected on `migrate dev`**: the DB was changed outside migrations; run `npx prisma migrate reset` (dev only, wipes data).

## Compile and run the project

```bash
# development
npm run start

# watch mode
npm run start:dev

# production mode
npm run start:prod
```

## Run tests

```bash
# unit tests
npm run test

# unit tests with the coverage gate (NFR-OPS-03: >= 60% overall,
# >= 80% on availability, booking and state-machine services)
npm run test:cov
```

### API tests (Vitest + Supertest, real PostgreSQL)

API tests live in `test/**/*.e2e-spec.ts` and use the configured PostgreSQL database with a dedicated `grandstay_test` schema.

Locally, `DATABASE_URL` is read from the environment or `.env`. The suite migrates and clears tables only inside that isolated schema, leaving the application's `public` schema untouched. CI can continue using its disposable database.

```bash
npm run test:e2e
```

- Test settings come from `.env.test`; the database URL comes from the environment or `.env`.
- Migrations are applied automatically before the suite (`test/setup/global-setup.ts`).
- The suite refuses to run unless `NODE_ENV=test`, the database is `grandstay_db` or ends in `_test`, and the selected schema is `grandstay_test`.
- Helpers in `test/utils/`: `createTestApp()` / `api(app)` (Supertest against the full `AppModule`), `resetDatabase()` (truncate test-schema tables), and user factories (`createAdmin()`, `createReceptionist()`, `createCustomer()`).

Example test:

```ts
import { api, createTestApp, TestApp } from './utils/app.js';
import { disconnectDatabase, resetDatabase } from './utils/db.js';
import { createCustomer } from './utils/factories.js';

describe('GET /something', () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await createTestApp();
  });

  beforeEach(resetDatabase);

  afterAll(async () => {
    await app.close();
    await disconnectDatabase();
  });

  it('returns 200', async () => {
    const customer = await createCustomer();
    await api(app).get('/something').expect(200);
  });
});
```

In CI (`.github/workflows/ci.yml`) the same suite runs against a PostgreSQL service container.

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible.

Check out the [NestJS deployment documentation](https://docs.nestjs.com/deployment) for more information.

For cloud deployment, configure the required environment variables and database connections in your hosting platform.

## Observability

In production applications, observability is essential for understanding how your service behaves, detecting issues early, and maintaining reliability.

For monitoring and observability, review the [NestJS documentation](https://docs.nestjs.com/).

## Resources

- Visit the [NestJS Documentation](https://docs.nestjs.com).
- For questions and support, please visit the [NestJS Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper, check out the official video [courses](https://courses.nestjs.com/).
- Need help with your project? Visit [NestJS Enterprise](https://enterprise.nestjs.com).

## Support

Nest is an MIT-licensed open source project.

## Stay in touch

- Website: [https://nestjs.com](https://nestjs.com/)
- X: [@nestframework](https://x.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
