import { BadRequestException, Injectable } from '@nestjs/common';
import type { Db } from '../../common/prisma/prisma.types';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { ClientsRepository } from '../clients/clients.repository';
import { StorageService } from '../files/storage/storage.service';
import type { GdprDeleteDto, GdprDeleteResponseDto } from './dto/gdpr.dto';

/**
 * GDPR / DPDP (India's Digital Personal Data Protection Act) data-subject rights for a client:
 * a full export of everything linked to them, and a careful, audited hard-delete of their
 * personal data. See `delete()` for the retention trade-off around invoices/payments.
 */
@Injectable()
export class GdprService {
  constructor(
    private readonly clients: ClientsRepository,
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  async export(user: RequestUser, clientId: string): Promise<Record<string, unknown>> {
    const orgId = user.organizationId;
    const client = await this.clients.findOneOrFail(orgId, clientId);

    const [contacts, projects, conversations, invoices, files, notes] = await Promise.all([
      this.prisma.contact.findMany({ where: { organizationId: orgId, clientId, deletedAt: null } }),
      this.prisma.project.findMany({ where: { organizationId: orgId, clientId, deletedAt: null } }),
      this.prisma.conversation.findMany({
        where: { organizationId: orgId, clientId, deletedAt: null },
        include: { messages: { where: { deletedAt: null }, orderBy: { createdAt: 'asc' } } },
      }),
      this.prisma.invoice.findMany({ where: { organizationId: orgId, clientId, deletedAt: null }, include: { items: true, payments: true } }),
      this.prisma.file.findMany({ where: { organizationId: orgId, entityType: 'client', entityId: clientId, deletedAt: null } }),
      this.prisma.note.findMany({ where: { organizationId: orgId, entityType: 'client', entityId: clientId, deletedAt: null } }),
    ]);

    await this.audit.record({ actor: user, action: 'client.gdpr_export', entityType: 'client', entityId: clientId, before: null, after: { exportedAt: new Date().toISOString() } });

    return {
      exportedAt: new Date().toISOString(),
      subjectAccessRequest: true,
      client,
      contacts,
      projects,
      conversations,
      invoices,
      files: files.map((f) => ({ id: f.id, originalName: f.originalName, mimeType: f.mimeType, sizeBytes: f.sizeBytes, folder: f.folder, createdAt: f.createdAt })),
      notes,
    };
  }

  async delete(user: RequestUser, clientId: string, dto: GdprDeleteDto): Promise<GdprDeleteResponseDto> {
    if (dto.confirm !== true) {
      throw new BadRequestException({ message: 'confirm must be true to proceed with an irreversible deletion', details: { field: 'confirm' } });
    }
    const orgId = user.organizationId;

    return this.tx.run(async (db: Db) => {
      const client = await this.clients.findOneOrFail(orgId, clientId, db);

      // Write the audit entry FIRST, against the clean "before" snapshot, so the trail
      // records exactly what existed at the moment deletion was requested and by whom —
      // before any anonymizing writes below touch the actor trail or the record itself.
      await this.audit.record(
        { actor: user, action: 'client.gdpr_delete', entityType: 'client', entityId: clientId, before: client, after: { reason: dto.reason, confirm: true } },
        db,
      );

      const [contacts, conversations, files, notes] = await Promise.all([
        db.contact.findMany({ where: { organizationId: orgId, clientId } }),
        db.conversation.findMany({ where: { organizationId: orgId, clientId } }),
        db.file.findMany({ where: { organizationId: orgId, entityType: 'client', entityId: clientId } }),
        db.note.findMany({ where: { organizationId: orgId, entityType: 'client', entityId: clientId } }),
      ]);
      const conversationIds = conversations.map((c) => c.id);

      // Hard-delete: personal communications, contact records and uploaded files.
      if (conversationIds.length) {
        await db.message.deleteMany({ where: { organizationId: orgId, conversationId: { in: conversationIds } } });
        await db.conversation.deleteMany({ where: { organizationId: orgId, id: { in: conversationIds } } });
      }
      await db.contact.deleteMany({ where: { organizationId: orgId, clientId } });
      await db.note.deleteMany({ where: { organizationId: orgId, entityType: 'client', entityId: clientId } });
      for (const file of files) {
        await this.storage.remove({ bucket: file.bucket, storageKey: file.storageKey }).catch(() => undefined);
      }
      await db.file.deleteMany({ where: { organizationId: orgId, entityType: 'client', entityId: clientId } });

      // Anonymize the client record itself. It cannot be hard-deleted: invoices and payments
      // reference it with onDelete: Restrict, and — per Indian tax law (GST / Income Tax Act),
      // which requires books of account and tax invoices to be retained for several years —
      // those financial records are kept intact, snapshot GST details included, rather than
      // scrubbed or deleted. Only non-financial personal data is erased.
      await db.client.update({
        where: { id: clientId },
        data: {
          name: '[deleted]',
          email: null,
          phone: null,
          website: null,
          gstin: null,
          pan: null,
          billingAddress: null,
          city: null,
          state: null,
          pincode: null,
          stateCode: null,
          industry: null,
        },
      });

      return {
        clientId,
        anonymizedAt: new Date().toISOString(),
        retentionNote:
          'Invoices and payments are retained unmodified for Indian tax-law compliance. Contacts, conversations/messages, notes and files were hard-deleted; the client record was anonymized rather than removed because invoices/payments reference it.',
        counts: { contacts: contacts.length, conversations: conversations.length, files: files.length, notes: notes.length },
      };
    });
  }
}
