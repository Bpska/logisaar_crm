import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module';
import { CommsModule } from '../comms/comms.module';
import { ContactsModule } from '../contacts/contacts.module';
import { EmailModule } from '../email/email.module';
import { LeadsModule } from '../leads/leads.module';
import { TagsModule } from '../tags/tags.module';
import { WhatsappModule } from '../whatsapp/whatsapp.module';
import { CampaignsController } from './campaigns.controller';
import { CampaignRecipientsRepository, CampaignsRepository } from './campaigns.repository';
import { CampaignsScheduler } from './campaigns.scheduler';
import { CampaignsService } from './campaigns.service';
import { UnsubscribesRepository } from '../email/email-hub.repository';

/** Bulk email / WhatsApp campaigns: audience -> recipients -> queued per-recipient sends -> delivery counters. */
@Module({
  imports: [CommsModule, ClientsModule, ContactsModule, LeadsModule, EmailModule, WhatsappModule, TagsModule],
  controllers: [CampaignsController],
  providers: [CampaignsService, CampaignsScheduler, CampaignsRepository, CampaignRecipientsRepository, UnsubscribesRepository],
  exports: [CampaignsService],
})
export class CampaignsModule {}
