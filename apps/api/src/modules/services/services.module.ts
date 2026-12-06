import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module';
import { ClientServicesController, ServicesController } from './services.controller';
import { ClientServicesRepository, RetainerPeriodsRepository, ServicesRepository } from './services.repository';
import { ServicesService } from './services.service';

@Module({
  imports: [ClientsModule],
  controllers: [ServicesController, ClientServicesController],
  providers: [ServicesService, ServicesRepository, ClientServicesRepository, RetainerPeriodsRepository],
  exports: [ServicesRepository],
})
export class ServicesModule {}
