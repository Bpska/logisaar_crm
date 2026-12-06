import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module';
import { CompaniesModule } from '../companies/companies.module';
import { ContactsModule } from '../contacts/contacts.module';
import { DealsModule } from '../deals/deals.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ProjectsModule } from '../projects/projects.module';
import { UsersModule } from '../users/users.module';
import { LeadAssignmentService } from './lead-assignment.service';
import { LeadAssignmentRulesController, LeadCaptureController } from './lead-capture.controller';
import {
  LeadAssignmentRulesRepository,
  LeadImportBatchesRepository,
  LeadImportDuplicatesRepository,
  LeadRemindersRepository,
  LeadWebhookLogRepository,
} from './lead-capture.repository';
import { LeadImportService } from './lead-import.service';
import { LeadIntakeService } from './lead-intake.service';
import { LeadOverdueScheduler } from './lead-overdue.scheduler';
import { LeadRemindersService } from './lead-reminders.service';
import { LeadScoringService } from './lead-scoring.service';
import { LeadWebhooksController } from './lead-webhooks.controller';
import { LeadWebhooksService } from './lead-webhooks.service';
import { LeadsController } from './leads.controller';
import { LeadActivitiesRepository, LeadsRepository } from './leads.repository';
import { LeadsService } from './leads.service';

@Module({
  imports: [UsersModule, ClientsModule, CompaniesModule, ContactsModule, DealsModule, NotificationsModule, ProjectsModule],
  // LeadCaptureController first: its static `/leads/overdue`, `/leads/import` must win over `/leads/:id`.
  controllers: [LeadCaptureController, LeadsController, LeadAssignmentRulesController, LeadWebhooksController],
  providers: [
    LeadsService,
    LeadsRepository,
    LeadActivitiesRepository,
    LeadAssignmentRulesRepository,
    LeadRemindersRepository,
    LeadImportBatchesRepository,
    LeadImportDuplicatesRepository,
    LeadWebhookLogRepository,
    LeadAssignmentService,
    LeadScoringService,
    LeadIntakeService,
    LeadImportService,
    LeadRemindersService,
    LeadOverdueScheduler,
    LeadWebhooksService,
  ],
  exports: [LeadsRepository, LeadActivitiesRepository, LeadIntakeService, LeadRemindersService],
})
export class LeadsModule {}
