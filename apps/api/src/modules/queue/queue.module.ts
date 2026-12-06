import type { DynamicModule } from '@nestjs/common';
import { Global, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BullModule, getQueueToken } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import type { Env } from '../../config/env.validation';
import { ALL_QUEUES } from './queue.constants';
import type { QueueName } from './queue.constants';
import { QueueService } from './queue.service';

export function queuesEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.REDIS_URL) && env.NODE_ENV !== 'test' && env.QUEUES_DISABLED !== 'true';
}

function redisConnection(url: string) {
  const u = new URL(url);
  return {
    host: u.hostname,
    port: Number(u.port || 6379),
    username: u.username || undefined,
    password: u.password ? decodeURIComponent(u.password) : undefined,
    db: u.pathname.length > 1 ? Number(u.pathname.slice(1)) : 0,
    tls: u.protocol === 'rediss:' ? {} : undefined,
    maxRetriesPerRequest: null,
  };
}

/**
 * BullMQ wiring for queues: email, whatsapp, automations, scheduled-messages.
 * Must be imported AFTER ConfigModule.forRoot() (reads process.env at import).
 * Processors live in their domain modules: `@Processor(QUEUE_NAMES.email)`.
 */
@Global()
@Module({})
export class QueueModule {
  static forRoot(): DynamicModule {
    if (!queuesEnabled()) {
      new Logger(QueueModule.name).log('Redis disabled: background queues are no-ops');
      return {
        module: QueueModule,
        providers: [{ provide: QueueService, useValue: new QueueService(null) }],
        exports: [QueueService],
      };
    }
    return {
      module: QueueModule,
      imports: [
        BullModule.forRootAsync({
          inject: [ConfigService],
          useFactory: (config: ConfigService<Env, true>) => ({
            connection: redisConnection(config.get('REDIS_URL', { infer: true })),
            prefix: 'logisaar',
          }),
        }),
        ...ALL_QUEUES.map((name) => BullModule.registerQueue({ name })),
      ],
      providers: [
        {
          provide: QueueService,
          inject: ALL_QUEUES.map((name) => getQueueToken(name)),
          useFactory: (...queues: Queue[]) =>
            new QueueService(new Map(queues.map((q, i) => [ALL_QUEUES[i] as QueueName, q]))),
        },
      ],
      exports: [QueueService, BullModule],
    };
  }
}
