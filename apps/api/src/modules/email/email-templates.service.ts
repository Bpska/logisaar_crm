import { Injectable } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { extractVariables, lookupPath, renderTemplate } from '../comms/lib/template-renderer';
import type {
  CreateEmailTemplateDto,
  EmailTemplatePreviewDto,
  EmailTemplateResponseDto,
  ListEmailTemplatesQueryDto,
  PreviewEmailTemplateDto,
  UpdateEmailTemplateDto,
} from './dto/email-template.dto';
import { toEmailTemplateDto } from './email-templates.mapper';
import { EMAIL_TEMPLATE_SEARCH_FIELDS, EMAIL_TEMPLATE_SORTABLE, EmailTemplatesRepository } from './email-templates.repository';

export function buildEmailTemplateFilters(query: ListEmailTemplatesQueryDto): Prisma.EmailTemplateWhereInput {
  const and: Prisma.EmailTemplateWhereInput[] = [];
  const search = buildSearchWhere(query.q, EMAIL_TEMPLATE_SEARCH_FIELDS);
  if (search) and.push(search);
  if (query.category) and.push({ category: query.category });
  if (query.isActive !== undefined) and.push({ isActive: query.isActive });
  return and.length ? { AND: and } : {};
}

@Injectable()
export class EmailTemplatesService {
  constructor(
    private readonly templates: EmailTemplatesRepository,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  async list(user: RequestUser, query: ListEmailTemplatesQueryDto): Promise<PaginatedResponse<EmailTemplateResponseDto>> {
    const { rows, total } = await this.templates.findPage(user.organizationId, {
      where: buildEmailTemplateFilters(query),
      ...buildListArgs(query, { sortable: EMAIL_TEMPLATE_SORTABLE, defaultSort: 'name' }),
    });
    return paginate(rows.map(toEmailTemplateDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<EmailTemplateResponseDto> {
    return toEmailTemplateDto(await this.templates.findOneOrFail(user.organizationId, id));
  }

  create(user: RequestUser, dto: CreateEmailTemplateDto): Promise<EmailTemplateResponseDto> {
    return this.tx.run(async (db) => {
      const row = await this.templates.create(
        user.organizationId,
        { ...dto, variables: dto.variables ?? extractVariables(dto.subject, dto.bodyHtml, dto.bodyText) },
        db,
      );
      await this.audit.record({ actor: user, action: 'email_template.create', entityType: null, entityId: row.id, after: row }, db);
      return toEmailTemplateDto(row);
    });
  }

  update(user: RequestUser, id: string, dto: UpdateEmailTemplateDto): Promise<EmailTemplateResponseDto> {
    return this.tx.run(async (db) => {
      const before = await this.templates.findOneOrFail(user.organizationId, id, db);
      const contentChanged = dto.subject !== undefined || dto.bodyHtml !== undefined || dto.bodyText !== undefined;
      const variables = dto.variables ?? (contentChanged ? extractVariables(dto.subject ?? before.subject, dto.bodyHtml ?? before.bodyHtml, dto.bodyText ?? before.bodyText) : undefined);
      const after = await this.templates.update(user.organizationId, id, { ...dto, ...(variables ? { variables } : {}) }, db);
      await this.audit.record({ actor: user, action: 'email_template.update', entityType: null, entityId: id, before, after }, db);
      return toEmailTemplateDto(after);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const before = await this.templates.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'email_template.delete', entityType: null, entityId: id, before }, db);
    });
  }

  async preview(user: RequestUser, id: string, dto: PreviewEmailTemplateDto): Promise<EmailTemplatePreviewDto> {
    const row = await this.templates.findOneOrFail(user.organizationId, id);
    const vars = dto.variables ?? {};
    return {
      subject: renderTemplate(row.subject, vars),
      bodyHtml: renderTemplate(row.bodyHtml, vars, { html: true }),
      missingVariables: extractVariables(row.subject, row.bodyHtml).filter((v) => lookupPath(vars, v) === undefined),
    };
  }
}
