import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module';
import { InvoicesModule } from '../invoices/invoices.module';
import { SettingsModule } from '../settings/settings.module';
import { RecurringInvoicesController } from './recurring-invoices.controller';
import { RecurringInvoicesRepository } from './recurring-invoices.repository';
import { RecurringInvoicesScheduler } from './recurring-invoices.scheduler';
import { RecurringInvoicesService } from './recurring-invoices.service';

@Module({
  imports: [ClientsModule, InvoicesModule, SettingsModule],
  controllers: [RecurringInvoicesController],
  providers: [RecurringInvoicesService, RecurringInvoicesRepository, RecurringInvoicesScheduler],
  exports: [RecurringInvoicesService],
})
export class RecurringInvoicesModule {}
