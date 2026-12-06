import { Module } from '@nestjs/common';
import { ServicesModule } from '../services/services.module';
import { ServicePackagesController } from './service-packages.controller';
import { ServicePackagesRepository } from './service-packages.repository';
import { ServicePackagesService } from './service-packages.service';

@Module({
  imports: [ServicesModule],
  controllers: [ServicePackagesController],
  providers: [ServicePackagesService, ServicePackagesRepository],
  exports: [ServicePackagesRepository],
})
export class ServicePackagesModule {}
