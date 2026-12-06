import { Global, Module } from '@nestjs/common';
import { ActivityLogService } from './activity/activity-log.service';
import { AuditService } from './audit/audit.service';
import { EncryptionService } from './crypto/encryption.service';
import { TransactionService } from './prisma/transaction.service';
import { ScopeService } from './scope/record-scope';

/** Cross-cutting services available everywhere without importing. */
@Global()
@Module({
  providers: [AuditService, ActivityLogService, EncryptionService, TransactionService, ScopeService],
  exports: [AuditService, ActivityLogService, EncryptionService, TransactionService, ScopeService],
})
export class CommonModule {}
