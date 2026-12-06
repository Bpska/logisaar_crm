import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { AuditService } from '../../common/audit/audit.service';
import { ActivityLogService } from '../../common/activity/activity-log.service';
import { buildListArgs, paginate } from '../../common/pagination/pagination';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { StorageService } from '../files/storage/storage.service';
import type { InvoiceResponseDto } from '../invoices/dto/invoice-response.dto';
import { toInvoiceDto } from '../invoices/invoices.mapper';
import { INVOICE_SORTABLE, InvoicesRepository } from '../invoices/invoices.repository';
import { NotificationsService } from '../notifications/notifications.service';
import type {
  DecideApprovalDto,
  ListPortalApprovalsQueryDto,
  ListPortalFilesQueryDto,
  ListPortalInvoicesQueryDto,
  ListPortalProjectsQueryDto,
  ListPortalSeoReportsQueryDto,
  PortalApprovalDto,
  PortalBrandingDto,
  PortalFileDto,
  PortalMeDto,
  PortalProjectDto,
  PortalSeoReportDto,
} from './dto/portal.dto';
import {
  toPortalApprovalDto,
  toPortalBrandingDto,
  toPortalClientDto,
  toPortalFileDto,
  toPortalInvoiceDto,
  toPortalProjectDto,
  toPortalSeoReportDto,
} from './portal.mapper';
import { PORTAL_APPROVAL_SORTABLE, PORTAL_FILE_SORTABLE, PORTAL_PROJECT_SORTABLE, PORTAL_SEO_REPORT_SORTABLE, PortalRepository } from './portal.repository';

/** Invoices a client may see: never drafts or voided ones. */
const HIDDEN_INVOICE_STATUSES = ['draft', 'void'] as const;

export interface PortalScope {
  orgId: string;
  clientId: string;
  userId: string;
}

/**
 * Pure isolation rule. Only portal users bound to a client get a scope; staff (and portal users
 * without a client) are rejected with 403. Every portal query is built from this scope, never from request input.
 */
export function portalScope(user: Pick<RequestUser, 'id' | 'organizationId' | 'isPortalUser' | 'clientId'>): PortalScope {
  if (!user.isPortalUser || !user.clientId) {
    throw new ForbiddenException('The client portal is only available to client users');
  }
  return { orgId: user.organizationId, clientId: user.clientId, userId: user.id };
}

@Injectable()
export class PortalService {
  constructor(
    private readonly portal: PortalRepository,
    private readonly invoices: InvoicesRepository,
    private readonly audit: AuditService,
    private readonly activity: ActivityLogService,
    private readonly notifications: NotificationsService,
    private readonly storage: StorageService,
    private readonly tx: TransactionService,
  ) {}

  /** Public, pre-auth: lets the portal login/shell theme itself before anyone signs in (multi-tenant, so a slug is required). */
  async branding(organizationSlug: string | undefined): Promise<PortalBrandingDto> {
    if (!organizationSlug) throw new NotFoundException({ message: 'organizationSlug is required', details: { field: 'organizationSlug' } });
    const org = await this.portal.findOrganizationBySlug(organizationSlug);
    if (!org) throw new NotFoundException({ message: 'Organization not found', details: { organizationSlug } });
    return toPortalBrandingDto(org);
  }

  /** portalScope + the client must exist and have portal access switched on. */
  private async scope(user: RequestUser): Promise<PortalScope> {
    const scope = portalScope(user);
    const client = await this.portal.findClient(scope.orgId, scope.clientId);
    if (!client || !client.portalEnabled) throw new ForbiddenException('Portal access is not enabled for this client');
    return scope;
  }

  async me(user: RequestUser): Promise<PortalMeDto> {
    const scope = portalScope(user);
    const [client, me, org] = await Promise.all([
      this.portal.findClient(scope.orgId, scope.clientId),
      this.portal.findUser(scope.orgId, scope.userId),
      this.portal.findOrganization(scope.orgId),
    ]);
    if (!client || !client.portalEnabled || !me) throw new ForbiddenException('Portal access is not enabled for this client');
    return {
      id: me.id,
      name: me.name,
      email: me.email,
      client: toPortalClientDto(client),
      organization: {
        name: org?.name ?? '',
        logoUrl: org?.logoUrl ?? null,
        primaryColor: org?.primaryColor ?? '#4F46E5',
        portalWelcomeMessage: org?.portalWelcomeMessage ?? null,
      },
    };
  }

  async projects(user: RequestUser, query: ListPortalProjectsQueryDto): Promise<PaginatedResponse<PortalProjectDto>> {
    const s = await this.scope(user);
    const { rows, total } = await this.portal.projectsPage(s.orgId, s.clientId, {
      ...buildListArgs(query, { sortable: PORTAL_PROJECT_SORTABLE, defaultSort: 'dueDate' }),
      q: query.q,
    });
    return paginate(rows.map(toPortalProjectDto), total, query);
  }

  async invoiceList(user: RequestUser, query: ListPortalInvoicesQueryDto): Promise<PaginatedResponse<InvoiceResponseDto>> {
    const s = await this.scope(user);
    const { rows, total } = await this.invoices.findPage(s.orgId, {
      where: {
        clientId: s.clientId,
        status: { notIn: [...HIDDEN_INVOICE_STATUSES] },
        ...(query.q ? { invoiceNumber: { contains: query.q, mode: 'insensitive' } } : {}),
      },
      ...buildListArgs(query, { sortable: INVOICE_SORTABLE, defaultSort: '-issueDate' }),
    });
    return paginate(rows.map((r) => toPortalInvoiceDto(toInvoiceDto(r))), total, query);
  }

  async invoice(user: RequestUser, id: string): Promise<InvoiceResponseDto> {
    const s = await this.scope(user);
    const row = await this.invoices.findFirst(s.orgId, { id, clientId: s.clientId, status: { notIn: [...HIDDEN_INVOICE_STATUSES] } });
    // Same 404 for "not yours" and "does not exist": no existence oracle across clients.
    if (!row) throw new NotFoundException({ message: 'Invoice not found', details: { id } });
    return toPortalInvoiceDto(toInvoiceDto(row));
  }

  async files(user: RequestUser, query: ListPortalFilesQueryDto): Promise<PaginatedResponse<PortalFileDto>> {
    const s = await this.scope(user);
    const { rows, total } = await this.portal.filesPage(s.orgId, s.clientId, {
      ...buildListArgs(query, { sortable: PORTAL_FILE_SORTABLE, defaultSort: '-createdAt' }),
      q: query.q,
    });
    const dtos = await Promise.all(rows.map(async (row) => toPortalFileDto(row, await this.storage.downloadUrl(row))));
    return paginate(dtos, total, query);
  }

  async seoReports(user: RequestUser, query: ListPortalSeoReportsQueryDto): Promise<PaginatedResponse<PortalSeoReportDto>> {
    const s = await this.scope(user);
    const { rows, total } = await this.portal.seoReportsPage(s.orgId, s.clientId, buildListArgs(query, { sortable: PORTAL_SEO_REPORT_SORTABLE, defaultSort: '-period' }));
    return paginate(rows.map(toPortalSeoReportDto), total, query);
  }

  async approvals(user: RequestUser, query: ListPortalApprovalsQueryDto): Promise<PaginatedResponse<PortalApprovalDto>> {
    const s = await this.scope(user);
    const statuses = query.status?.map((st) => (st === 'rejected' ? ('changes_requested' as const) : st));
    const { rows, total } = await this.portal.approvalsPage(s.orgId, s.clientId, {
      ...buildListArgs(query, { sortable: PORTAL_APPROVAL_SORTABLE, defaultSort: '-updatedAt' }),
      statuses,
    });
    return paginate(rows.map(toPortalApprovalDto), total, query);
  }

  /** POST /portal/approvals/:id. approved -> approved; rejected -> changes_requested. Only a pending request can be decided. */
  async decideApproval(user: RequestUser, id: string, dto: DecideApprovalDto): Promise<PortalApprovalDto> {
    const s = await this.scope(user);
    const approved = dto.decision === 'approved';
    const comment = dto.comment?.trim() || undefined;
    const row = await this.tx.run(async (db) => {
      const before = await this.portal.findApproval(s.orgId, s.clientId, id, db);
      if (!before) throw new NotFoundException({ message: 'Approval not found', details: { id } });
      if (before.approvalStatus !== 'pending') {
        throw new ConflictException({ message: `This request was already decided (${before.approvalStatus})`, details: { status: before.approvalStatus } });
      }
      const after = await this.portal.decide(
        s.orgId,
        s.clientId,
        id,
        { approvalStatus: approved ? 'approved' : 'changes_requested', approvedAt: approved ? new Date() : null },
        db,
      );
      if (!after) throw new ConflictException({ message: 'This request was already decided' });
      await this.audit.record({ actor: user, action: `milestone.approval_${dto.decision}`, entityType: 'milestone', entityId: id, before, after }, db);
      await this.activity.log(
        {
          actor: user,
          organizationId: s.orgId,
          entityType: 'milestone',
          entityId: id,
          action: `milestone.approval_${dto.decision}`,
          description: comment ?? `Client ${approved ? 'approved' : 'requested changes on'} "${after.name}"`,
          metadata: { decision: dto.decision, projectId: after.projectId, ...(comment ? { comment } : {}) },
        },
        db,
      );
      return after;
    });
    const managerId = row.project.managerId;
    if (managerId) {
      await this.notifications
        .create({
          organizationId: s.orgId,
          userId: managerId,
          type: 'system',
          title: `Client ${approved ? 'approved' : 'requested changes on'}: ${row.name}`,
          body: comment,
          link: `/projects/${row.projectId}`,
          entityType: 'milestone',
          entityId: row.id,
          data: { decision: dto.decision },
        })
        .catch(() => undefined); // a failed push must not undo the decision
    }
    return toPortalApprovalDto(row);
  }
}
