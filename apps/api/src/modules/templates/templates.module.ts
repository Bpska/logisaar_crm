import { Module } from '@nestjs/common';
import { ServicesModule } from '../services/services.module';
import { ProjectTemplatesController } from './templates.controller';
import { ProjectTemplatesRepository, TemplateTasksRepository } from './templates.repository';
import { ProjectTemplatesService } from './templates.service';

@Module({
  imports: [ServicesModule],
  controllers: [ProjectTemplatesController],
  providers: [ProjectTemplatesService, ProjectTemplatesRepository, TemplateTasksRepository],
  exports: [ProjectTemplatesRepository],
})
export class TemplatesModule {}
