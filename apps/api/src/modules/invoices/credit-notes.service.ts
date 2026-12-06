import { Injectable } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, paginate } from '../../common/pagination/pagination';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import type { CreateCreditNoteDto, CreditNoteResponseDto, ListCreditNotesQueryDto } from './dto/credit-note.dto';
import { applyCreditNote, formatCreditNoteNumber } from './lib/credit-note';
import { toCreditNoteDto } from './credit-notes.mapper';
import { CREDIT_NOTE_SORTABLE, CreditNotesRepository } from './credit-notes.repository';
import { InvoicesRepository } from './invoices.repository';
import { OrganizationRepository } from '../settings/settings.repository';

@Injectable()
export class CreditNotesService {
  constructor(
    private readonly creditNotes: CreditNotesRepository,
    private readonly invoices: InvoicesRepository,
    private readonly orgs: OrganizationRepository,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  async list(user: RequestUser, query: ListCreditNotesQueryDto): Promise<PaginatedResponse<CreditNoteResponseDto>> {
    const { rows, total } = await this.creditNotes.findPage(user.organizationId, {
      where: query.invoiceId ? { invoiceId: query.invoiceId } : {},
      ...buildListArgs(query, { sortable: CREDIT_NOTE_SORTABLE, defaultSort: '-createdAt' }),
    });
    return paginate(rows.map(toCreditNoteDto), total, query);
  }

  /** `POST /invoices/:id/credit-notes`: reduces the invoice's balance due like a payment. */
  create(user: RequestUser, invoiceId: string, dto: CreateCreditNoteDto): Promise<CreditNoteResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      await this.invoices.lock(orgId, invoiceId, db);
      const invoice = await this.invoices.findOneOrFail(orgId, invoiceId, db);
      const amount = new Prisma.Decimal(dto.amount);
      const settlement = applyCreditNote(invoice, amount);
      const org = await this.orgs.findOrFail(orgId, db);
      const seq = await this.creditNotes.nextSequence(orgId, db);
      const number = formatCreditNoteNumber(org.invoicePrefix, seq);
      const created = await this.creditNotes.create(orgId, { invoiceId, createdById: user.id, number, amount, reason: dto.reason }, db);
      const after = await this.invoices.update(orgId, invoiceId, { balanceDue: settlement.balanceDue, amountPaid: settlement.amountPaid, status: settlement.balanceDue.lte(0) ? 'paid' : invoice.status }, db);
      await this.audit.record({ actor: user, action: 'create', entityType: 'credit_note', entityId: created.id, after: created }, db);
      await this.audit.record({ actor: user, action: 'update', entityType: 'invoice', entityId: invoiceId, before: invoice, after }, db);
      return toCreditNoteDto(created);
    });
  }
}
