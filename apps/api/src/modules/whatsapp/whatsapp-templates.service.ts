import { BadRequestException, Injectable } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import type { Prisma, TemplateApprovalStatus, WhatsappTemplateCategory } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { IntegrationsService } from '../integrations/integrations.service';
import type {
  CreateWhatsappTemplateDto,
  ListWhatsappTemplatesQueryDto,
  UpdateWhatsappTemplateDto,
  WhatsappTemplateResponseDto,
  WhatsappTemplateSyncResultDto,
} from './dto/whatsapp-template.dto';
import type { MetaTemplate } from './whatsapp-cloud.client';
import { WhatsappCloudClient, WhatsappCloudError } from './whatsapp-cloud.client';
import { WhatsappCredentialsService } from './whatsapp-credentials.service';
import { toWhatsappTemplateDto } from './whatsapp-templates.mapper';
import { WHATSAPP_TEMPLATE_SEARCH_FIELDS, WHATSAPP_TEMPLATE_SORTABLE, WhatsappTemplatesRepository } from './whatsapp-templates.repository';

/** Meta -> local approval status. DISABLED/PAUSED templates cannot be sent. */
export function mapMetaStatus(status: string | undefined): TemplateApprovalStatus {
  switch ((status ?? '').toUpperCase()) {
    case 'APPROVED':
      return 'approved';
    case 'REJECTED':
      return 'rejected';
    case 'PAUSED':
    case 'DISABLED':
      return 'paused';
    default:
      return 'pending';
  }
}

export function mapMetaCategory(category: string | undefined): WhatsappTemplateCategory {
  const c = (category ?? '').toLowerCase();
  return c === 'marketing' || c === 'authentication' ? c : 'utility';
}

/** Positional placeholders `{{1}}..{{n}}` in a template body -> ['1', ..., 'n']. */
export function positionalVariables(bodyText: string): string[] {
  const max = Math.max(0, ...[...bodyText.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((m) => Number(m[1])));
  return Array.from({ length: max }, (_, i) => String(i + 1));
}

export function buildWhatsappTemplateFilters(query: ListWhatsappTemplatesQueryDto): Prisma.WhatsappTemplateWhereInput {
  const and: Prisma.WhatsappTemplateWhereInput[] = [];
  const search = buildSearchWhere(query.q, WHATSAPP_TEMPLATE_SEARCH_FIELDS);
  if (search) and.push(search);
  if (query.approvalStatus) and.push({ approvalStatus: { in: query.approvalStatus } });
  if (query.category) and.push({ category: query.category });
  if (query.language) and.push({ language: query.language });
  return and.length ? { AND: and } : {};
}

@Injectable()
export class WhatsappTemplatesService {
  constructor(
    private readonly templates: WhatsappTemplatesRepository,
    private readonly credentials: WhatsappCredentialsService,
    private readonly integrations: IntegrationsService,
    private readonly cloud: WhatsappCloudClient,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  async list(user: RequestUser, query: ListWhatsappTemplatesQueryDto): Promise<PaginatedResponse<WhatsappTemplateResponseDto>> {
    const { rows, total } = await this.templates.findPage(user.organizationId, {
      where: buildWhatsappTemplateFilters(query),
      ...buildListArgs(query, { sortable: WHATSAPP_TEMPLATE_SORTABLE, defaultSort: 'name' }),
    });
    return paginate(rows.map(toWhatsappTemplateDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<WhatsappTemplateResponseDto> {
    return toWhatsappTemplateDto(await this.templates.findOneOrFail(user.organizationId, id));
  }

  create(user: RequestUser, dto: CreateWhatsappTemplateDto): Promise<WhatsappTemplateResponseDto> {
    return this.tx.run(async (db) => {
      const row = await this.templates.create(
        user.organizationId,
        {
          name: dto.name,
          language: dto.language ?? 'en',
          category: dto.category,
          bodyText: dto.bodyText,
          components: (dto.components ?? [{ type: 'BODY', text: dto.bodyText }]) as Prisma.InputJsonArray,
          variables: dto.variables ?? positionalVariables(dto.bodyText),
          approvalStatus: 'pending',
        },
        db,
      );
      await this.audit.record({ actor: user, action: 'whatsapp_template.create', entityType: null, entityId: row.id, after: row }, db);
      return toWhatsappTemplateDto(row);
    });
  }

  update(user: RequestUser, id: string, dto: UpdateWhatsappTemplateDto): Promise<WhatsappTemplateResponseDto> {
    return this.tx.run(async (db) => {
      const before = await this.templates.findOneOrFail(user.organizationId, id, db);
      const { components, ...rest } = dto;
      const after = await this.templates.update(
        user.organizationId,
        id,
        { ...rest, ...(components ? { components: components as Prisma.InputJsonArray } : {}), ...(dto.bodyText && !dto.variables ? { variables: before.variables.length ? before.variables : positionalVariables(dto.bodyText) } : {}) },
        db,
      );
      await this.audit.record({ actor: user, action: 'whatsapp_template.update', entityType: null, entityId: id, before, after }, db);
      return toWhatsappTemplateDto(after);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const before = await this.templates.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'whatsapp_template.delete', entityType: null, entityId: id, before }, db);
    });
  }

  /** POST /whatsapp-templates/sync: pull templates + approval statuses from the WhatsApp Business Account. */
  async sync(user: RequestUser): Promise<WhatsappTemplateSyncResultDto> {
    const orgId = user.organizationId;
    const creds = await this.credentials.resolve(orgId);
    if (!creds) throw new BadRequestException({ message: 'WhatsApp is not configured (connect the whatsapp_cloud integration or set WHATSAPP_* variables)' });
    let remote: MetaTemplate[];
    try {
      remote = await this.cloud.listTemplates(creds);
    } catch (e) {
      if (creds.integrationId) await this.integrations.markSynced(orgId, creds.integrationId, (e as Error).message);
      if (e instanceof WhatsappCloudError) {
        throw new BadRequestException({ message: `WhatsApp sync failed: ${e.message}`, details: { status: e.status, code: e.code } });
      }
      throw e;
    }
    let created = 0;
    let updated = 0;
    await this.tx.run(async (db) => {
      for (const t of remote) {
        const bodyText = t.components?.find((c) => c.type === 'BODY')?.text ?? '';
        const approvalStatus = mapMetaStatus(t.status);
        const base = {
          category: mapMetaCategory(t.category),
          bodyText,
          components: (t.components ?? []) as Prisma.InputJsonArray,
          approvalStatus,
          providerTemplateId: t.id ?? null,
          rejectionReason: approvalStatus === 'rejected' && t.rejected_reason && t.rejected_reason !== 'NONE' ? t.rejected_reason : null,
        };
        const existing = await this.templates.findFirst(orgId, { name: t.name, language: t.language }, db);
        const now = new Date();
        const { created: wasCreated } = await this.templates.upsertFromProvider(
          orgId,
          { name: t.name, language: t.language },
          {
            ...base,
            // keep hand-tuned variable names; refresh only when the placeholder count changed
            variables: existing && existing.variables.length === positionalVariables(bodyText).length ? existing.variables : positionalVariables(bodyText),
            ...(approvalStatus === 'approved' && !existing?.approvedAt ? { approvedAt: now } : {}),
          },
          { ...base, variables: positionalVariables(bodyText), submittedAt: now, approvedAt: approvalStatus === 'approved' ? now : null },
          db,
        );
        if (wasCreated) created++;
        else updated++;
      }
      await this.audit.record({ actor: user, action: 'whatsapp_template.sync', entityType: null, entityId: orgId, after: { created, updated, total: remote.length } }, db);
    });
    if (creds.integrationId) await this.integrations.markSynced(orgId, creds.integrationId, null);
    return { created, updated, total: remote.length };
  }
}
