import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module';
import { EmailModule } from '../email/email.module';
import { FilesModule } from '../files/files.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ProjectsModule } from '../projects/projects.module';
import { ServicesModule } from '../services/services.module';
import { UsersModule } from '../users/users.module';
import { OnboardingPublicLinkService } from './onboarding-public-link.service';
import { OnboardingReminderScheduler } from './onboarding-reminder.scheduler';
import { OnboardingTemplatesService } from './onboarding-templates.service';
import { OnboardingController, OnboardingTemplatesController, PublicOnboardingController } from './onboarding.controller';
import {
  OnboardingChecklistsRepository,
  OnboardingItemsRepository,
  OnboardingPublicLinksRepository,
  OnboardingTemplateItemsRepository,
  OnboardingTemplatesRepository,
} from './onboarding.repository';
import { OnboardingService } from './onboarding.service';

@Module({
  imports: [ClientsModule, ProjectsModule, ServicesModule, UsersModule, NotificationsModule, FilesModule, EmailModule],
  // Templates controller first: `onboarding/templates` must not be shadowed by `onboarding/:x` style routes.
  controllers: [OnboardingTemplatesController, OnboardingController, PublicOnboardingController],
  providers: [
    OnboardingService,
    OnboardingTemplatesService,
    OnboardingPublicLinkService,
    OnboardingReminderScheduler,
    OnboardingChecklistsRepository,
    OnboardingItemsRepository,
    OnboardingTemplatesRepository,
    OnboardingTemplateItemsRepository,
    OnboardingPublicLinksRepository,
  ],
  exports: [OnboardingService, OnboardingChecklistsRepository],
})
export class OnboardingModule {}
