import { BadRequestException, Injectable } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import type { Db } from '../../common/prisma/prisma.types';
import { TransactionService } from '../../common/prisma/transaction.service';
import { orgRefs } from '../../common/repository/org-refs';
import type { RequestUser } from '../../common/types/request-user';
import { ClientsRepository } from '../clients/clients.repository';
import { CompaniesRepository } from '../companies/companies.repository';
import { toContactDto } from './contacts.mapper';
import { CONTACT_SEARCH_FIELDS, CONTACT_SORTABLE, ContactsRepository } from './contacts.repository';
import type { ContactResponseDto, CreateContactDto, ListContactsQueryDto, UpdateContactDto } from './dto/contact.dto';

export function buildContactFilters(query: ListContactsQueryDto): Prisma.ContactWhereInput {
  const and: Prisma.ContactWhereInput[] = [];
  const search = buildSearchWhere(query.q, CONTACT_SEARCH_FIELDS);
  if (search) and.push(search);
  if (query.clientId) and.push({ clientId: query.clientId });
  if (query.companyId) and.push({ companyId: query.companyId });
  if (query.leadId) and.push({ leadId: query.leadId });
  if (query.isPrimary !== undefined) and.push({ isPrimary: query.isPrimary });
  return and.length ? { AND: and } : {};
}

@Injectable()
export class ContactsService {
  constructor(
    private readonly contacts: ContactsRepository,
    private readonly clients: ClientsRepository,
    private readonly companies: CompaniesRepository,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  async list(user: RequestUser, query: ListContactsQueryDto): Promise<PaginatedResponse<ContactResponseDto>> {
    const { rows, total } = await this.contacts.findPage(user.organizationId, {
      where: buildContactFilters(query),
      ...buildListArgs(query, { sortable: CONTACT_SORTABLE, defaultSort: '-isPrimary,firstName' }),
    });
    return paginate(rows.map(toContactDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<ContactResponseDto> {
    return toContactDto(await this.contacts.findOneOrFail(user.organizationId, id));
  }

  create(user: RequestUser, dto: CreateContactDto): Promise<ContactResponseDto> {
    return this.tx.run(async (db) => {
      await this.assertRefs(user.organizationId, dto, db);
      const created = await this.contacts.create(user.organizationId, dto, db);
      if (created.isPrimary && created.clientId) await this.contacts.clearPrimary(user.organizationId, created.clientId, created.id, db);
      await this.audit.record({ actor: user, action: 'create', entityType: 'contact', entityId: created.id, after: created }, db);
      return toContactDto(created);
    });
  }

  update(user: RequestUser, id: string, dto: UpdateContactDto): Promise<ContactResponseDto> {
    return this.tx.run(async (db) => {
      const before = await this.contacts.findOneOrFail(user.organizationId, id, db);
      await this.assertRefs(user.organizationId, dto, db);
      const after = await this.contacts.update(user.organizationId, id, dto, db);
      if (after.isPrimary && after.clientId) await this.contacts.clearPrimary(user.organizationId, after.clientId, id, db);
      await this.audit.record({ actor: user, action: 'update', entityType: 'contact', entityId: id, before, after }, db);
      return toContactDto(after);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const before = await this.contacts.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'delete', entityType: 'contact', entityId: id, before }, db);
    });
  }

  private async assertRefs(orgId: string, dto: Partial<CreateContactDto>, db: Db): Promise<void> {
    if (dto.clientId && !(await this.clients.exists(orgId, dto.clientId, db))) {
      throw new BadRequestException({ message: 'clientId not found', details: { field: 'clientId' } });
    }
    if (dto.companyId && !(await this.companies.exists(orgId, dto.companyId, db))) {
      throw new BadRequestException({ message: 'companyId not found', details: { field: 'companyId' } });
    }
    if (dto.leadId && !(await orgRefs(db, orgId).lead(dto.leadId))) {
      throw new BadRequestException({ message: 'leadId not found', details: { field: 'leadId' } });
    }
  }
}
