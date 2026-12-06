import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import type { IncomingMessage } from 'node:http';
import { CommonModule } from './common/common.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { PermissionsGuard } from './common/guards/permissions.guard';
import { createValidationPipe } from './common/pipes/validation';
import { PrismaModule } from './common/prisma/prisma.module';
import type { Env } from './config/env.validation';
import { envValidationSchema } from './config/env.validation';
// Fully built modules
import { AuthModule } from './modules/auth/auth.module';
import { ClientsModule } from './modules/clients/clients.module';
import { HealthModule } from './modules/health/health.module';
import { LeadsModule } from './modules/leads/leads.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { QueueModule } from './modules/queue/queue.module';
import { RolesModule } from './modules/roles/roles.module';
import { TeamsModule } from './modules/teams/teams.module';
import { UsersModule } from './modules/users/users.module';
// Scaffolds (repository-only or empty) — implement following modules/leads
import { AuditModule } from './modules/audit/audit.module';
import { AutomationsModule } from './modules/automations/automations.module';
import { CampaignsModule } from './modules/campaigns/campaigns.module';
import { CommsModule } from './modules/comms/comms.module';
import { CompaniesModule } from './modules/companies/companies.module';
import { ContactsModule } from './modules/contacts/contacts.module';
import { DealsModule } from './modules/deals/deals.module';
import { EmailModule } from './modules/email/email.module';
import { FilesModule } from './modules/files/files.module';
import { InvoicesModule } from './modules/invoices/invoices.module';
import { RecurringInvoicesModule } from './modules/recurring-invoices/recurring-invoices.module';
import { OnboardingModule } from './modules/onboarding/onboarding.module';
import { PortalModule } from './modules/portal/portal.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { ProposalsModule } from './modules/proposals/proposals.module';
import { ServicePackagesModule } from './modules/service-packages/service-packages.module';
import { SeoReportsModule } from './modules/seo-reports/seo-reports.module';
import { ReportsModule } from './modules/reports/reports.module';
import { ServicesModule } from './modules/services/services.module';
import { SettingsModule } from './modules/settings/settings.module';
import { TasksModule } from './modules/tasks/tasks.module';
import { TemplatesModule } from './modules/templates/templates.module';
import { TimeEntriesModule } from './modules/time-entries/time-entries.module';
import { WhatsappModule } from './modules/whatsapp/whatsapp.module';
import { TagsModule } from './modules/tags/tags.module';
import { ScheduledMessagesModule } from './modules/scheduled-messages/scheduled-messages.module';
import { NotesModule } from './modules/notes/notes.module';
import { CustomFieldsModule } from './modules/custom-fields/custom-fields.module';
import { SavedFiltersModule } from './modules/saved-filters/saved-filters.module';
import { AiFeaturesModule } from './modules/ai/ai-features.module';
import { SearchModule } from './modules/search/search.module';
import { ApiKeysModule } from './modules/api-keys/api-keys.module';
import { WebhooksLogModule } from './modules/webhooks-log/webhooks-log.module';
import { DataExportModule } from './modules/data-export/data-export.module';
import { GdprModule } from './modules/gdpr/gdpr.module';

@Module({
  imports: [
    // ConfigModule MUST stay first: QueueModule.forRoot() reads the loaded env.
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: ['.env', '../../.env'],
      validationSchema: envValidationSchema,
      validationOptions: { allowUnknown: true, abortEarly: false },
    }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        pinoHttp: {
          level: config.get('LOG_LEVEL', { infer: true }),
          genReqId: (req: IncomingMessage) => (req as IncomingMessage & { id?: string }).id ?? '',
          customProps: () => ({ context: 'HTTP' }),
          redact: ['req.headers.authorization', 'req.headers.cookie', 'req.body.password', 'req.body.refreshToken'],
          autoLogging: { ignore: (req: IncomingMessage) => req.url?.endsWith('/health') ?? false },
          serializers: {
            req: (req: { id: string; method: string; url: string }) => ({ id: req.id, method: req.method, url: req.url }),
          },
          transport:
            config.get('NODE_ENV', { infer: true }) === 'development'
              ? { target: 'pino-pretty', options: { singleLine: true, translateTime: 'SYS:HH:MM:ss' } }
              : undefined,
        },
      }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        throttlers: [
          { name: 'default', ttl: config.get('THROTTLE_TTL_MS', { infer: true }), limit: config.get('THROTTLE_LIMIT', { infer: true }) },
        ],
      }),
    }),
    EventEmitterModule.forRoot(),
    PrismaModule,
    CommonModule,
    QueueModule.forRoot(),
    HealthModule,
    AuthModule,
    UsersModule,
    RolesModule,
    TeamsModule,
    NotificationsModule,
    LeadsModule,
    ClientsModule,
    // scaffolds
    ContactsModule,
    CompaniesModule,
    DealsModule,
    ProposalsModule,
    ServicePackagesModule,
    SeoReportsModule,
    ServicesModule,
    ProjectsModule,
    TasksModule,
    TimeEntriesModule,
    TemplatesModule,
    OnboardingModule,
    CommsModule,
    EmailModule,
    WhatsappModule,
    CampaignsModule,
    FilesModule,
    InvoicesModule,
    RecurringInvoicesModule,
    ReportsModule,
    AutomationsModule,
    AuditModule,
    SettingsModule,
    PortalModule,
    CustomFieldsModule,
    NotesModule,
    TagsModule,
    ScheduledMessagesModule,
    SavedFiltersModule,
    AiFeaturesModule,
    SearchModule,
    ApiKeysModule,
    WebhooksLogModule,
    DataExportModule,
    GdprModule,
  ],
  providers: [
    { provide: APP_PIPE, useFactory: createValidationPipe },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    // Guard order matters: rate limit -> authenticate -> authorize.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
})
export class AppModule {}
