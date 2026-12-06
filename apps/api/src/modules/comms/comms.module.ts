import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module';
import { ContactsModule } from '../contacts/contacts.module';
import { LeadsModule } from '../leads/leads.module';
import { UsersModule } from '../users/users.module';
import { CallLogsController } from './call-logs.controller';
import { CallLogsService } from './call-logs.service';
import { CannedResponsesController } from './canned-responses.controller';
import { CannedResponsesService } from './canned-responses.service';
import { CallLogsRepository, CannedResponsesRepository, ConversationsRepository, MessagesRepository } from './comms.repository';
import { ConversationsController } from './conversations.controller';
import { ConversationsService } from './conversations.service';
import { TemplateContextService } from './template-context.service';
import { CommsThreadsService } from './threads.service';

/** Conversations, messages, call logs, canned responses and the thread plumbing shared by email / WhatsApp / campaigns. */
@Module({
  imports: [ClientsModule, ContactsModule, LeadsModule, UsersModule],
  controllers: [ConversationsController, CallLogsController, CannedResponsesController],
  providers: [
    ConversationsService,
    CallLogsService,
    CannedResponsesService,
    CommsThreadsService,
    TemplateContextService,
    ConversationsRepository,
    MessagesRepository,
    CallLogsRepository,
    CannedResponsesRepository,
  ],
  exports: [CommsThreadsService, TemplateContextService, ConversationsRepository, MessagesRepository],
})
export class CommsModule {}
