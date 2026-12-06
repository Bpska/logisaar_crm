import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module';
import { ContactsModule } from '../contacts/contacts.module';
import { EmailModule } from '../email/email.module';
import { LeadsModule } from '../leads/leads.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { UsersModule } from '../users/users.module';
import { WhatsappModule } from '../whatsapp/whatsapp.module';
import { AutomationActionsService } from './automation-actions.service';
import { AutomationsController } from './automations.controller';
import { AutomationsProcessor } from './automations.processor';
import { AutomationRunsRepository, AutomationsRepository } from './automations.repository';
import { AutomationsService } from './automations.service';

/** Rule engine: conditions + actions triggered by domain events (lead.created, task.completed, ...). */
@Module({
  imports: [UsersModule, LeadsModule, ClientsModule, ContactsModule, EmailModule, WhatsappModule, NotificationsModule],
  controllers: [AutomationsController],
  providers: [AutomationsService, AutomationActionsService, AutomationsProcessor, AutomationsRepository, AutomationRunsRepository],
  exports: [AutomationsService],
})
export class AutomationsModule {}
