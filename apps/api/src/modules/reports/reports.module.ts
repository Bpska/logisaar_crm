import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthModule } from '../auth/auth.module';
import { createEmailProvider, EmailProvider } from '../email/email-provider';
import { TasksModule } from '../tasks/tasks.module';
import { CustomReportsController } from './custom-reports.controller';
import { CustomReportQueryRunner, CustomReportsRepository } from './custom-reports.repository';
import { CustomReportsService } from './custom-reports.service';
import { ReportsController } from './reports.controller';
import { ReportsRepository } from './reports.repository';
import { ReportsService } from './reports.service';
import { ScheduledReportsController } from './scheduled-reports.controller';
import { ScheduledReportsRepository } from './scheduled-reports.repository';
import { ScheduledReportsScheduler } from './scheduled-reports.scheduler';
import { ScheduledReportsService } from './scheduled-reports.service';

@Module({
  imports: [TasksModule, AuthModule],
  controllers: [ReportsController, CustomReportsController, ScheduledReportsController],
  providers: [
    ReportsService,
    ReportsRepository,
    CustomReportsRepository,
    CustomReportQueryRunner,
    CustomReportsService,
    ScheduledReportsRepository,
    ScheduledReportsService,
    ScheduledReportsScheduler,
    // Transactional mail transport for report emails with attachments (same wiring as
    // NotificationsModule / AuthModule: internal mail, not threaded into the client comms inbox).
    { provide: EmailProvider, inject: [ConfigService], useFactory: createEmailProvider },
  ],
  exports: [ReportsService],
})
export class ReportsModule {}
