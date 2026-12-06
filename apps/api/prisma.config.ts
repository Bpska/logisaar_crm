/**
 * Prisma 6.19 configuration (engine-less / "Rust-free" mode).
 *
 * The CLI (migrate, db seed, studio) and the generated client both talk to
 * Postgres through the `@prisma/adapter-pg` driver adapter, so no Rust
 * query/schema engine binaries are downloaded (binaries.prisma.sh is not
 * reachable in every environment).
 */
import 'dotenv/config';
import path from 'node:path';
import { defineConfig } from 'prisma/config';
import { PrismaPg } from '@prisma/adapter-pg';

export default defineConfig({
  experimental: { adapter: true },
  engine: 'js',
  schema: path.join('prisma', 'schema.prisma'),
  migrations: {
    path: path.join('prisma', 'migrations'),
    seed: 'tsx prisma/seed.ts',
  },
  adapter: async () => new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
