import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module';
import { CommsModule } from '../comms/comms.module';
import { ContactsModule } from '../contacts/contacts.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { LeadsModule } from '../leads/leads.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { WhatsappCloudClient } from './whatsapp-cloud.client';
import { WhatsappCredentialsService } from './whatsapp-credentials.service';
import { WhatsappTemplatesController } from './whatsapp-templates.controller';
import { WhatsappTemplatesRepository } from './whatsapp-templates.repository';
import { WhatsappTemplatesService } from './whatsapp-templates.service';
import { WhatsappController } from './whatsapp.controller';
import { WhatsappProcessor } from './whatsapp.processor';
import { WhatsappService } from './whatsapp.service';
import { WebhookLogRepository } from './whatsapp-webhook.repository';
import { WhatsappWebhookController } from './whatsapp-webhook.controller';
import { WhatsappWebhookService } from './whatsapp-webhook.service';

/** WhatsApp Business Cloud API: sending, templates and the inbound webhook. */
@Module({
  imports: [CommsModule, ClientsModule, ContactsModule, LeadsModule, IntegrationsModule, NotificationsModule],
  controllers: [WhatsappController, WhatsappTemplatesController, WhatsappWebhookController],
  providers: [
    WhatsappService,
    WhatsappProcessor,
    WhatsappTemplatesService,
    WhatsappTemplatesRepository,
    WhatsappCredentialsService,
    WhatsappCloudClient,
    WhatsappWebhookService,
    WebhookLogRepository,
  ],
  exports: [WhatsappService, WhatsappTemplatesRepository, WhatsappCredentialsService],
})
export class WhatsappModule {}
