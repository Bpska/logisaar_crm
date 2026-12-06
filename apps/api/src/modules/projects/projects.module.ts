import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module';
import { ContactsModule } from '../contacts/contacts.module';
import { ServicesModule } from '../services/services.module';
import { TemplatesModule } from '../templates/templates.module';
import { UsersModule } from '../users/users.module';
import { AiModule } from '../ai/ai.module';
import { EmailModule } from '../email/email.module';
import { WhatsappModule } from '../whatsapp/whatsapp.module';
import { ProjectsController } from './projects.controller';
import { ProjectProgressService } from './projects.progress';
import { MilestonesRepository, ProjectMembersRepository, ProjectsRepository, WeeklyUpdateDraftsRepository } from './projects.repository';
import { ProjectsService } from './projects.service';
import { ProjectRiskService } from './projects.risk';

@Module({
  imports: [ClientsModule, ServicesModule, TemplatesModule, UsersModule, AiModule, EmailModule, WhatsappModule, ContactsModule],
  controllers: [ProjectsController],
  providers: [
    ProjectsService,
    ProjectProgressService,
    ProjectRiskService,
    ProjectsRepository,
    MilestonesRepository,
    ProjectMembersRepository,
    WeeklyUpdateDraftsRepository,
  ],
  exports: [ProjectsRepository, MilestonesRepository, ProjectProgressService],
})
export class ProjectsModule {}
