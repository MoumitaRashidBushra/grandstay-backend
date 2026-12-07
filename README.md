# GrandStay Backend

[![Backend CI](https://github.com/MoumitaRashidBushra/grandstay-backend/actions/workflows/ci.yml/badge.svg)](https://github.com/MoumitaRashidBushra/grandstay-backend/actions/workflows/ci.yml)

<p align="center">
  <a href="http://nestjs.com/" target="blank">
    <img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" />
  </a>
</p>

<p align="center">
  Backend API for the GrandStay Hotel Booking & Reservation Management System, built with NestJS, TypeScript, and PostgreSQL.
</p>

## Description

GrandStay backend provides authentication, account management, room management, reservations, payments, and other hotel-management APIs.

The application uses the NestJS framework with Prisma ORM and PostgreSQL.

## Project setup

### Prerequisites

- Node.js 24.9+ (the Jest suite loads ESM packages such as fontkit; the API also runs on Node.js 22.12+)
- npm
- PostgreSQL 16+
- Docker Desktop (recommended for local PostgreSQL setup)

### Install and configure

```bash
npm install
```

Create your environment file:

```powershell
Copy-Item .env.example .env
```

Configure the required environment variables before running the application.

## Docker Compose setup (PostgreSQL)

This project runs its local database in Docker Compose using the service defined in `docker-compose.yml`.

The PostgreSQL container automatically runs `docker/postgres/init.sql` on first startup, which creates the required `btree_gist` extension for the schema.

### 1. Configure environment variables

Create or update the root `.env` file:

```env
POSTGRES_DB=grandstay_db
POSTGRES_USER=postgres
POSTGRES_PASSWORD=change_me
POSTGRES_PORT=5432

DATABASE_URL=postgresql://postgres:change_me@localhost:5432/grandstay_db
DIRECT_URL=postgresql://postgres:change_me@localhost:5432/grandstay_db
```

Use the same database credentials in `DATABASE_URL` and `DIRECT_URL` for local development.

### 2. Start the database container

```bash
docker compose up -d
```

Check database status:

```bash
docker compose ps
```

View logs:

```bash
docker compose logs -f postgres
```

Stop the database:

```bash
docker compose down
```

The database is exposed on `localhost:5432`, persists in the Docker volume `grandstay_pgdata`, and is initialized by `docker/postgres/init.sql`.

### 3. Run Prisma migrations

After PostgreSQL is running:

```bash
npx prisma migrate deploy
```

Generate the Prisma Client manually if needed:

```bash
npx prisma generate
```

If you want demo data:

```bash
npx prisma db seed
```

### 4. Reset the database

Use this only for local development when you want a clean database state.

Full reset with Docker volume removal:

```bash
docker compose down -v
docker compose up -d
npx prisma migrate reset
```

This removes the database volume, recreates the PostgreSQL container, and resets the schema and seed data.

Manual destructive reset:

```bash
psql -U postgres -h localhost -d grandstay_db -f prisma/drop_all.sql
npx prisma migrate deploy
npx prisma db seed
```

## Run the backend locally

Once PostgreSQL is running and migrations are applied:

```bash
npm run start:dev
```

### Environment variables

Configure the following variables in your `.env` file:

| Variable            | Description                                                    | Example                 |
| ------------------- | -------------------------------------------------------------- | ----------------------- |
| `NODE_ENV`          | Runtime environment                                            | `development`           |
| `PORT`              | HTTP port                                                      | `3000`                  |
| `POSTGRES_DB`       | PostgreSQL database name                                       | `grandstay_db`          |
| `POSTGRES_USER`     | PostgreSQL username                                            | `postgres`              |
| `POSTGRES_PASSWORD` | PostgreSQL password                                            | `change_me`             |
| `POSTGRES_PORT`     | PostgreSQL port                                                | `5432`                  |
| `DATABASE_URL`      | PostgreSQL connection string used by Prisma                    | Local PostgreSQL URL    |
| `DIRECT_URL`        | Direct PostgreSQL connection string used for Prisma migrations | Local PostgreSQL URL    |
| `JWT_ACCESS_SECRET` | Required signing secret for access tokens                      | Long random secret      |
| `JWT_EXPIRES_IN`    | Access-token lifetime (`s`, `m`, `h`, or `d`)                  | `15m`                   |
| `CORS_ORIGIN`       | Exact browser frontend origin allowed by CORS                  | `http://localhost:5173` |

For deployment, configure the appropriate environment variables in the hosting platform.

Never commit real secrets or environment files to Git.

## Database (Prisma)

The data layer uses Prisma 5 with PostgreSQL.

Files live in `prisma/`:

| File                   | Purpose                                                       |
| ---------------------- | ------------------------------------------------------------- |
| `prisma/schema.prisma` | Data model (users, rooms, bookings, payments, invoices, etc.) |
| `prisma/migrations/`   | SQL migration history                                         |
| `prisma/seed.js`       | Development seed data                                         |
| `prisma/drop_all.sql`  | Destructive helper that drops every table (development only)  |

See `docs/erd.md` and `docs/schema.md` for the ERD and schema documentation.

### 1. Generate the Prisma Client

```bash
npx prisma generate
```

**Important:** The backend build script automatically generates the Prisma Client before compiling the NestJS application.

The build script in `package.json` is:

```json
"build": "prisma generate && nest build"
```

This ensures that the Prisma Client is generated during every build, including Vercel deployments.

You may still run `npx prisma generate` manually when you modify `prisma/schema.prisma` and need to regenerate the client during local development.

### 2. Run migrations

```bash
# Development: apply pending migrations
npx prisma migrate dev

# Production / CI: apply existing migrations only
npx prisma migrate deploy

# Check migration status
npx prisma migrate status
```

To change the schema, edit `prisma/schema.prisma` and run:

```bash
npx prisma migrate dev --name describe_change
```

Then commit the generated folder under `prisma/migrations/`.

Constraints Prisma cannot express are added by hand-editing the migration SQL.

### 3. Seed the database

```bash
npx prisma db seed
```

This runs `node prisma/seed.js`, configured under `"prisma"."seed"` in `package.json`.

The seed script:

- Is development only and re-runnable.
- Deletes existing data before recreating it.
- Is deterministic.
- Creates hotel settings, room categories, rooms, users, and bookings with related records.

Seeded accounts (all use the password `Password@123`):

| Role         | Email                                                  |
| ------------ | ------------------------------------------------------ |
| ADMIN        | `admin@grandstay.example`                              |
| RECEPTIONIST | `reception1@grandstay.example`, `reception2@...`, etc. |
| CUSTOMER     | Generated from names, e.g. `rahim.uddin@example.com`   |

The script prints a summary when it finishes.

> Never run the seed against a production database.

### Useful commands

```bash
# Open Prisma Studio
npx prisma studio

# Drop everything and re-apply migrations, then seed
npx prisma migrate reset

# Validate / format the schema
npx prisma validate
npx prisma format

# Manually drop all tables (destructive, development only)
psql -U USER -h localhost -d DBNAME -f prisma/drop_all.sql
```

## Quick start (fresh clone)

```bash
npm install
Copy-Item .env.example .env
docker compose up -d
npx prisma migrate deploy
npm run build
npm run start:dev
```

The `npm run build` command automatically executes `prisma generate` before `nest build`.

## Build and run

```bash
# Build the application (generates Prisma Client automatically)
npm run build

# Development
npm run start

# Watch mode
npm run start:dev

# Production mode
npm run start:prod
```

The compiled application is generated in the `dist/` directory.

## Deployment

GrandStay backend is deployed using Vercel.

### Vercel deployment configuration

Configure the following environment variables in the Vercel project:

- `NODE_ENV`
- `JWT_ACCESS_SECRET`
- `DATABASE_URL`
- `DIRECT_URL`
- `CORS_ORIGIN`

Use the correct database connection strings for each environment.

The Vercel Preview environment is used for staging deployments from the `master` branch. Production deployments use the `main` branch.

Set `CORS_ORIGIN` to the exact frontend origin for each deployment environment. On Vercel, the refresh-token cookie uses `SameSite=None; Secure` so browsers can send it to the separate backend origin. The frontend API client must send credentialed requests, and auth endpoints reject requests with a mismatched `Origin`.

### Prisma Client generation

Vercel uses cached dependencies during builds. Therefore, Prisma Client generation must be explicitly included in the build process.

The project handles this through the build script:

```json
"build": "prisma generate && nest build"
```

Do not remove the `prisma generate` step from the build script.

### Node.js runtime configuration

The Vercel project uses a supported Node.js runtime.

For the current Vercel Preview deployment, the following runtime configuration is used:

| Variable       | Value                           |
| -------------- | ------------------------------- |
| `NODE_OPTIONS` | `--experimental-require-module` |

Configure this as a **Config** environment variable in Vercel Preview if required by the deployed runtime.

### Deployment checklist

- Configure environment variables in Vercel.
- Ensure the correct Neon database branch is connected.
- Ensure Prisma migrations are applied.
- Ensure the build command runs `prisma generate`.
- Verify the deployment logs and API response after deployment.

Never commit production credentials or `.env` files.

## Run tests

```bash
# Unit tests
npm run test

# Unit tests with coverage
npm run test:cov

# End-to-end tests
npm run test:e2e

# Authentication tests
npm run test:auth

# Access matrix tests
npm run test:access
```

### API tests (Jest + Supertest, real PostgreSQL)

API tests live in `test/**/*.e2e-spec.ts` and use PostgreSQL with a dedicated `grandstay_test` schema.

Locally, `DATABASE_URL` is read from the environment or `.env`. The suite migrates and clears tables only inside that isolated schema.

The suite refuses to run unless:

- `NODE_ENV=test`
- The database is `grandstay_db` or ends in `_test`
- The selected schema is `grandstay_test`

Helpers in `test/utils/` include:

- `createTestApp()` / `api(app)`
- `resetDatabase()`
- `createAdmin()`
- `createReceptionist()`
- `createCustomer()`

In CI (`.github/workflows/ci.yml`), the same suite runs against a PostgreSQL service container.

## Troubleshooting

- **`P1001: Can't reach database server`**: Check PostgreSQL is running and `DATABASE_URL` host, port, and credentials are correct.
- **`P1003` / database does not exist**: Create the database first.
- **`extension "btree_gist" is not available`**: Install the PostgreSQL contrib package or use a role allowed to create extensions.
- **`@prisma/client did not initialize yet`**: Run `npx prisma generate`.
- **Prisma Client initialization error on Vercel**: Verify that the build script includes `prisma generate && nest build`.
- **Drift detected on `migrate dev`**: The database was changed outside migrations; run `npx prisma migrate reset` (development only, wipes data).

## Observability

For monitoring and observability, review the [NestJS documentation](https://docs.nestjs.com/).

## Resources

- [NestJS Documentation](https://docs.nestjs.com)
- [NestJS Discord](https://discord.gg/G7Qnnhy)
- [NestJS Courses](https://courses.nestjs.com/)

## License

Nest is an MIT-licensed open source project.
