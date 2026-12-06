import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { requestIdMiddleware } from './common/middleware/request-id.middleware';
import type { Env } from './config/env.validation';
import { parseCorsOrigins } from './config/env.validation';
import { SocketIoAdapter } from './modules/notifications/socket-io.adapter';

export const API_PREFIX = 'api/v1';
export const DOCS_PATH = 'api/docs';

/**
 * Everything that must be identical in main.ts and the e2e tests.
 * (Global pipe/filter/guards are providers in AppModule.)
 */
export function configureApp(app: INestApplication): INestApplication {
  const config = app.get(ConfigService<Env, true>);
  const origins = parseCorsOrigins(config.get('CORS_ORIGINS', { infer: true }));

  app.useLogger(app.get(Logger));
  app.use(requestIdMiddleware);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'https:'],
        },
      },
    }),
  );
  app.enableCors({
    origin: origins,
    credentials: true,
    exposedHeaders: ['x-request-id', 'retry-after'],
  });
  app.setGlobalPrefix(API_PREFIX);
  app.useWebSocketAdapter(new SocketIoAdapter(app, origins));
  app.enableShutdownHooks();

  if (config.get('SWAGGER_ENABLED', { infer: true })) {
    const doc = new DocumentBuilder()
      .setTitle('Logisaar CRM API')
      .setDescription(
        'REST API for Logisaar CRM. Errors: `{ statusCode, error, message, details?, path, timestamp, requestId }`. ' +
          'Lists: `?page&pageSize(<=100)&sort=-createdAt,name&q=` -> `{ data, meta }`.',
      )
      .setVersion('1.0')
      .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' })
      .addServer('/')
      .build();
    const document = SwaggerModule.createDocument(app, doc);
    SwaggerModule.setup(DOCS_PATH, app, document, {
      jsonDocumentUrl: `${DOCS_PATH}-json`,
      swaggerOptions: { persistAuthorization: true },
    });
  }
  return app;
}
