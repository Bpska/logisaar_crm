import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module';
import { CommsModule } from '../comms/comms.module';
import { ContactsModule } from '../contacts/contacts.module';
import { EmailModule } from '../email/email.module';
import { LeadsModule } from '../leads/leads.module';
import { WhatsappModule } from '../whatsapp/whatsapp.module';
import { ScheduledMessagesController } from './scheduled-messages.controller';
import { ScheduledMessagesDispatcher } from './scheduled-messages.dispatcher';
import { ScheduledMessagesProcessor } from './scheduled-messages.processor';
import { ScheduledMessagesRepository } from './scheduled-messages.repository';
import { ScheduledMessagesService } from './scheduled-messages.service';

@Module({
  imports: [CommsModule, ClientsModule, ContactsModule, LeadsModule, EmailModule, WhatsappModule],
  controllers: [ScheduledMessagesController],
  providers: [ScheduledMessagesService, ScheduledMessagesDispatcher, ScheduledMessagesProcessor, ScheduledMessagesRepository],
  exports: [ScheduledMessagesService],
})
export class ScheduledMessagesModule {}
