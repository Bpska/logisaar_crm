import { Module } from '@nestjs/common';
import { CompaniesModule } from '../companies/companies.module';
import { TagsModule } from '../tags/tags.module';
import { UsersModule } from '../users/users.module';
import { ClientHealthScheduler } from './client-health.scheduler';
import { ClientHealthService } from './client-health.service';
import { ClientsController } from './clients.controller';
import { ClientsRepository } from './clients.repository';
import { ClientsService } from './clients.service';

@Module({
  imports: [CompaniesModule, UsersModule, TagsModule],
  controllers: [ClientsController],
  providers: [ClientsService, ClientsRepository, ClientHealthService, ClientHealthScheduler],
  exports: [ClientsRepository, ClientHealthService],
})
export class ClientsModule {}
