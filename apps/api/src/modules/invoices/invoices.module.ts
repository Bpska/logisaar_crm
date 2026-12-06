import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module';
import { ContactsModule } from '../contacts/contacts.module';
import { EmailModule } from '../email/email.module';
import { ProjectsModule } from '../projects/projects.module';
import { ServicesModule } from '../services/services.module';
import { SettingsModule } from '../settings/settings.module';
import { CreditNotesController } from './credit-notes.controller';
import { CreditNotesRepository } from './credit-notes.repository';
import { CreditNotesService } from './credit-notes.service';
import { InvoiceOverdueScheduler } from './invoice-overdue.scheduler';
import { InvoicesController } from './invoices.controller';
import { InvoicesRepository, PaymentsRepository } from './invoices.repository';
import { InvoicesService } from './invoices.service';
import { RazorpayWebhookController } from './razorpay-webhook.controller';
import { RazorpayWebhookRepository } from './razorpay-webhook.repository';
import { RazorpayWebhookService } from './razorpay-webhook.service';
import { RazorpayService } from './razorpay.service';
import { TaxesController } from './taxes.controller';
import { TaxesRepository } from './taxes.repository';
import { TaxesService } from './taxes.service';

@Module({
  imports: [ClientsModule, ContactsModule, ProjectsModule, ServicesModule, SettingsModule, EmailModule],
  controllers: [InvoicesController, TaxesController, CreditNotesController, RazorpayWebhookController],
  providers: [
    InvoicesService,
    InvoicesRepository,
    PaymentsRepository,
    TaxesService,
    TaxesRepository,
    InvoiceOverdueScheduler,
    RazorpayService,
    RazorpayWebhookService,
    RazorpayWebhookRepository,
    CreditNotesService,
    CreditNotesRepository,
  ],
  exports: [InvoicesService, InvoicesRepository, TaxesRepository],
})
export class InvoicesModule {}
