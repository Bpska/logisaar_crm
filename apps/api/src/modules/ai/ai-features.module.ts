import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module';
import { CommsModule } from '../comms/comms.module';
import { DealsModule } from '../deals/deals.module';
import { InvoicesModule } from '../invoices/invoices.module';
import { LeadsModule } from '../leads/leads.module';
import { ProjectsModule } from '../projects/projects.module';
import { ProposalsModule } from '../proposals/proposals.module';
import { TasksModule } from '../tasks/tasks.module';
import { AiController } from './ai.controller';
import { AiFeaturesService } from './ai-features.service';
import { AiModule } from './ai.module';

/**
 * HTTP surface of the AI assistant (`/ai/*`). Kept separate from the core `AiModule` (provider +
 * ai_call_logs) because it reads from many domain modules, and `ProjectsModule` (which TasksModule
 * imports) itself imports `AiModule` for weekly updates: putting the controller in AiModule would
 * create an import cycle.
 */
@Module({
  imports: [AiModule, ClientsModule, CommsModule, DealsModule, InvoicesModule, LeadsModule, ProjectsModule, ProposalsModule, TasksModule],
  controllers: [AiController],
  providers: [AiFeaturesService],
})
export class AiFeaturesModule {}
