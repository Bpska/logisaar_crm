# Logisaar CRM

Production-grade, multi-user CRM and client-operations platform for Logisaar Technology. It covers the full client lifecycle:

**lead -> proposal -> onboarding -> delivery -> reporting -> billing -> retention**

Core capabilities:

- Lead, deal and client management, with per-client progress and onboarding checklists
- Project and task delivery, with time tracking
- Email and WhatsApp messaging from inside the client record
- Invoicing with GST (CGST/SGST/IGST) support
- A client portal for progress, files, invoices and approvals
- Role-based access control and an audit trail

## Architecture

```
                         +-----------------------+
   Browser  ------------>|  web (React + Vite)   |  :5173 dev / :8080 docker (nginx)
                         +-----------+-----------+
                                     | REST /api/v1, Socket.IO
                         +-----------v-----------+
                         |  api (NestJS, modular |  :4000  (Swagger: /api/docs)
                         |  monolith, RBAC)      |
                         +--+--------+--------+--+
                            |        |        |
                  +---------v--+ +---v----+ +-v-----------------+
                  | PostgreSQL | | Redis  | | S3-compatible     |
                  | 16 (Prisma)| | 7      | | storage (MinIO)   |
                  |  :5432     | | :6379  | |  :9000            |
                  +------------+ +--------+ +-------------------+
                       BullMQ jobs and Socket.IO adapter use Redis.
                  External: SMTP / Resend (email), WhatsApp Business Cloud API (Meta)
```

## Folder layout

```
logisaar-crm/
├── apps/
│   ├── api/                 NestJS backend, Prisma schema and migrations (prisma/)
│   └── web/                 React + Vite frontend, nginx config for production
├── packages/
│   └── shared-types/        @logisaar/shared-types: enums, DTO contracts, PERMISSIONS
├── docs/                    Specification and design documents (SPEC.md, ER-DIAGRAM.md)
├── .github/workflows/       CI pipeline
├── docker-compose.yml       Local full stack (postgres, redis, minio, api, web)
├── .env.example             Environment template
└── tsconfig.base.json       Shared strict TypeScript config
```

## Prerequisites

- **Node.js 22** (see `engines` in `package.json`)
- **pnpm 10**, the version pinned by the `packageManager` field. Run `corepack enable` once and pnpm is selected automatically.
- **PostgreSQL 16** with user `postgres` and password `bps`
- **Redis 7**
- **Docker** (optional, for the containerised stack)

## Local setup

```bash
# 1. Environment
cp .env.example .env            # Generate JWT_ACCESS_SECRET, JWT_REFRESH_SECRET and ENCRYPTION_KEY
                                # with: openssl rand -hex 32

# 2. Dependencies (also installs the Git hooks through Husky)
pnpm install

# 3. Database
createdb logisaar_crm           # Connects as postgres / bps (see DATABASE_URL in .env)
pnpm --filter api prisma:migrate
pnpm --filter api seed

# 4. Run API and web together
pnpm dev
```

Open the web app at http://localhost:5173 and the API docs at http://localhost:4000/api/docs.

### Demo logins

| Area          | Email                    | Password    |
| ------------- | ------------------------ | ----------- |
| Staff CRM     | admin@logisaar.in        | Admin@123   |
| Client portal | portal@client-demo.in    | Client@123  |

These accounts are created by the seed script. Change the passwords before using the system with real data.

### Windows notes

- Copy the environment template in PowerShell with `copy .env.example .env`.
- The PostgreSQL Windows installer creates the superuser `postgres` by default. Set its password to `bps` during installation, or update `DATABASE_URL` and `POSTGRES_PASSWORD` in `.env` to match.
- Run `createdb` from the PostgreSQL `bin` folder if it is not on your `PATH`, or create the database with pgAdmin.

## Docker

```bash
cp .env.example .env
docker compose up --build
```

| Service    | URL                          |
| ---------- | ---------------------------- |
| Web (nginx) | http://localhost:8080       |
| API        | http://localhost:4000/api/v1 |
| MinIO console | http://localhost:9001     |

Compose starts PostgreSQL, Redis and MinIO, creates the `logisaar-crm` bucket, applies Prisma migrations and then starts the API. The web container serves the built SPA and proxies `/api` and `/socket.io` to the API.

## Testing

```bash
pnpm test          # All workspaces (Jest + Supertest for the API, Vitest + RTL for the web)
pnpm typecheck     # TypeScript across all workspaces
pnpm lint          # ESLint across all workspaces
pnpm format:check  # Prettier check
```

CI (`.github/workflows/ci.yml`) runs lint, typecheck, migrations, tests and builds against PostgreSQL 16 and Redis 7 service containers, then builds the Docker images.

## Documentation

- [Entity-relationship diagram](docs/ER-DIAGRAM.md)
- [Specification](docs/SPEC.md)
- Swagger / OpenAPI: http://localhost:4000/api/docs (when the API is running)
