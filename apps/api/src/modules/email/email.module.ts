import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientsModule } from '../clients/clients.module';
import { CommsModule } from '../comms/comms.module';
import { ContactsModule } from '../contacts/contacts.module';
import { LeadsModule } from '../leads/leads.module';
import { EmailEventsRepository, UnsubscribesRepository } from './email-hub.repository';
import { createEmailProvider, EmailProvider } from './email-provider';
import { EmailSequencesController } from './email-sequences.controller';
import { EmailSequenceEnrollmentsRepository, EmailSequencesRepository } from './email-sequences.repository';
import { EmailSequencesScheduler } from './email-sequences.scheduler';
import { EmailSequencesService } from './email-sequences.service';
import { EmailTemplatesController } from './email-templates.controller';
import { EmailTemplatesRepository } from './email-templates.repository';
import { EmailTemplatesService } from './email-templates.service';
import { EmailTrackingController } from './email-tracking.controller';
import { EmailTrackingService } from './email-tracking.service';
import { EmailController } from './email.controller';
import { EmailProcessor } from './email.processor';
import { EmailService } from './email.service';
import { InboundEmailWebhookController } from './inbound-email-webhook.controller';
import { InboundEmailWebhookService } from './inbound-email-webhook.service';
import { PublicUnsubscribeController } from './public-unsubscribe.controller';
import { UnsubscribesController } from './unsubscribes.controller';
import { UnsubscribesService } from './unsubscribes.service';

@Module({
  imports: [CommsModule, ClientsModule, ContactsModule, LeadsModule],
  controllers: [
    EmailController,
    EmailTemplatesController,
    EmailTrackingController,
    EmailSequencesController,
    UnsubscribesController,
    PublicUnsubscribeController,
    InboundEmailWebhookController,
  ],
  providers: [
    EmailService,
    EmailProcessor,
    EmailTemplatesService,
    EmailTemplatesRepository,
    EmailEventsRepository,
    UnsubscribesRepository,
    UnsubscribesService,
    EmailTrackingService,
    EmailSequencesRepository,
    EmailSequenceEnrollmentsRepository,
    EmailSequencesService,
    EmailSequencesScheduler,
    InboundEmailWebhookService,
    { provide: EmailProvider, inject: [ConfigService], useFactory: createEmailProvider },
  ],
  exports: [EmailService, EmailTemplatesRepository, EmailProvider, EmailTrackingService, UnsubscribesRepository],
})
export class EmailModule {}
