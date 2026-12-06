import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module';
import { DealsModule } from '../deals/deals.module';
import { FilesModule } from '../files/files.module';
import { InvoicesModule } from '../invoices/invoices.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ProjectsModule } from '../projects/projects.module';
import { ServicePackagesModule } from '../service-packages/service-packages.module';
import { ServicesModule } from '../services/services.module';
import { SettingsModule } from '../settings/settings.module';
import { UsersModule } from '../users/users.module';
import { ProposalAcceptanceRepository } from './proposal-acceptance.repository';
import { ProposalsController, PublicProposalsController } from './proposals.controller';
import { ProposalsPublicService } from './proposals-public.service';
import { ProposalItemsRepository, ProposalsRepository } from './proposals.repository';
import { ProposalsService } from './proposals.service';

@Module({
  imports: [ClientsModule, DealsModule, ServicesModule, ServicePackagesModule, SettingsModule, InvoicesModule, ProjectsModule, UsersModule, NotificationsModule, FilesModule],
  controllers: [ProposalsController, PublicProposalsController],
  providers: [ProposalsService, ProposalsPublicService, ProposalsRepository, ProposalItemsRepository, ProposalAcceptanceRepository],
  exports: [ProposalsRepository],
})
export class ProposalsModule {}
