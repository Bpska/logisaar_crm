import { Module } from '@nestjs/common';
import { AuditLogsController } from './audit.controller';
import { AuditLogsRepository } from './audit.repository';
import { AuditLogsService } from './audit.service';

/** Read API over audit_logs. Writes are done by the global `AuditService` (CommonModule). */
@Module({
  controllers: [AuditLogsController],
  providers: [AuditLogsService, AuditLogsRepository],
  exports: [AuditLogsRepository],
})
export class AuditModule {}
