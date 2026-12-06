import 'dotenv/config';

// E2E runs against the real database from apps/api/.env, without Redis.
process.env.NODE_ENV = 'test';
process.env.REDIS_URL = '';
process.env.LOG_LEVEL = process.env.LOG_LEVEL ?? 'silent';
process.env.AUTH_THROTTLE_LIMIT = process.env.AUTH_THROTTLE_LIMIT ?? '100';
