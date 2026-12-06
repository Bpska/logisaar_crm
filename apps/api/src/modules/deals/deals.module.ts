import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module';
import { CompaniesModule } from '../companies/companies.module';
import { ContactsModule } from '../contacts/contacts.module';
import { UsersModule } from '../users/users.module';
import { DealsController, PipelinesController } from './deals.controller';
import { DealsRepository, PipelineStagesRepository, PipelinesRepository } from './deals.repository';
import { DealsService } from './deals.service';
import { PipelinesService } from './pipelines.service';

@Module({
  imports: [UsersModule, ClientsModule, CompaniesModule, ContactsModule],
  controllers: [DealsController, PipelinesController],
  providers: [DealsService, PipelinesService, DealsRepository, PipelinesRepository, PipelineStagesRepository],
  exports: [DealsRepository, PipelinesRepository],
})
export class DealsModule {}
