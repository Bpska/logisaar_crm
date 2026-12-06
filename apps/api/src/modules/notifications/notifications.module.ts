import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthModule } from '../auth/auth.module';
import { createEmailProvider, EmailProvider } from '../email/email-provider';
import { NotificationDigestScheduler } from './notification-digest.scheduler';
import { NotificationDigestService } from './notification-digest.service';
import { NotificationMailerService } from './notification-mailer.service';
import { NotificationPreferencesRepository } from './notification-preferences.repository';
import { NotificationPreferencesService } from './notification-preferences.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsGateway } from './notifications.gateway';
import { NotificationsRepository } from './notifications.repository';
import { NotificationsService } from './notifications.service';

@Module({
  imports: [AuthModule],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    NotificationsRepository,
    NotificationsGateway,
    NotificationPreferencesRepository,
    NotificationPreferencesService,
    NotificationMailerService,
    NotificationDigestService,
    NotificationDigestScheduler,
    // Transactional mail transport for internal alerts/digests (same wiring as AuthModule's
    // password-reset mail; importing EmailModule here would create an import cycle).
    { provide: EmailProvider, inject: [ConfigService], useFactory: createEmailProvider },
  ],
  exports: [NotificationsService, NotificationDigestService],
})
export class NotificationsModule {}
