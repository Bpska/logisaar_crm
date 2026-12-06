import { Module } from '@nestjs/common';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';
import { OrganizationRepository } from './settings.repository';

@Module({
  controllers: [SettingsController],
  providers: [SettingsService, OrganizationRepository],
  exports: [OrganizationRepository],
})
export class SettingsModule {}
