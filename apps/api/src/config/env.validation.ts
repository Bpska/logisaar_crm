import Joi from 'joi';

/** Typed view of the validated environment (use with `ConfigService<Env, true>`). */
export interface Env {
  NODE_ENV: 'development' | 'test' | 'production';
  API_PORT: number;
  DATABASE_URL: string;
  /** Empty string disables BullMQ (queues become no-ops). */
  REDIS_URL: string;
  JWT_ACCESS_SECRET: string;
  JWT_REFRESH_SECRET: string;
  JWT_ACCESS_TTL: string;
  JWT_REFRESH_TTL: string;
  /** 64 hex chars = 32-byte AES-256-GCM key. */
  ENCRYPTION_KEY: string;
  /** Comma-separated browser origins. */
  CORS_ORIGINS: string;
  LOG_LEVEL: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
  THROTTLE_TTL_MS: number;
  THROTTLE_LIMIT: number;
  AUTH_THROTTLE_LIMIT: number;
  SWAGGER_ENABLED: boolean;
}

const duration = Joi.string().pattern(/^\d+(ms|s|m|h|d)?$/);

export const envValidationSchema = Joi.object<Env>({
  NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),
  API_PORT: Joi.number().port().default(4000),
  DATABASE_URL: Joi.string()
    .uri({ scheme: ['postgres', 'postgresql'] })
    .required(),
  REDIS_URL: Joi.string().uri({ scheme: ['redis', 'rediss'] }).allow('').default(''),
  JWT_ACCESS_SECRET: Joi.string().min(16).required(),
  JWT_REFRESH_SECRET: Joi.string().min(16).required(),
  JWT_ACCESS_TTL: duration.default('15m'),
  JWT_REFRESH_TTL: duration.default('7d'),
  ENCRYPTION_KEY: Joi.string().hex().length(64).required(),
  CORS_ORIGINS: Joi.string().allow('').default('http://localhost:5173'),
  LOG_LEVEL: Joi.string()
    .valid('fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent')
    .default('info'),
  THROTTLE_TTL_MS: Joi.number().integer().min(1000).default(60_000),
  THROTTLE_LIMIT: Joi.number().integer().min(1).default(300),
  AUTH_THROTTLE_LIMIT: Joi.number().integer().min(1).default(20),
  SWAGGER_ENABLED: Joi.boolean().default(true),
});

/** Parses `15m`, `7d`, `3600` (seconds) or `500ms` into whole seconds. */
export function durationToSeconds(value: string): number {
  const match = /^(\d+)(ms|s|m|h|d)?$/.exec(value.trim());
  if (!match) throw new Error(`Invalid duration: ${value}`);
  const n = Number(match[1]);
  switch (match[2]) {
    case 'ms':
      return Math.max(1, Math.floor(n / 1000));
    case 'm':
      return n * 60;
    case 'h':
      return n * 3600;
    case 'd':
      return n * 86_400;
    default:
      return n;
  }
}

export function parseCorsOrigins(value: string): string[] {
  return value
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}
