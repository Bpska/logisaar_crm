import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import type { CreateUnsubscribeDto, ListUnsubscribesQueryDto, UnsubscribeConfirmationDto, UnsubscribeResponseDto } from './dto/unsubscribe.dto';
import { toUnsubscribeDto } from './email-hub.mapper';
import { UNSUBSCRIBE_SEARCH_FIELDS, UNSUBSCRIBE_SORTABLE, UnsubscribesRepository } from './email-hub.repository';
import { buildUnsubscribeToken, verifyUnsubscribeToken } from './lib/tracking';

@Injectable()
export class UnsubscribesService {
  constructor(
    private readonly unsubscribes: UnsubscribesRepository,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
    private readonly config: ConfigService,
  ) {}

  private get hmacSecret(): string {
    return this.config.get<string>('ENCRYPTION_KEY') ?? 'dev-secret';
  }

  buildToken(orgId: string, email: string): string {
    return buildUnsubscribeToken({ orgId, email }, this.hmacSecret);
  }

  async list(user: RequestUser, query: ListUnsubscribesQueryDto): Promise<PaginatedResponse<UnsubscribeResponseDto>> {
    const search = buildSearchWhere(query.email, UNSUBSCRIBE_SEARCH_FIELDS);
    const { rows, total } = await this.unsubscribes.findPage(user.organizationId, {
      where: search,
      ...buildListArgs(query, { sortable: UNSUBSCRIBE_SORTABLE, defaultSort: '-at' }),
    });
    return paginate(rows.map(toUnsubscribeDto), total, query);
  }

  create(user: RequestUser, dto: CreateUnsubscribeDto): Promise<UnsubscribeResponseDto> {
    const orgId = user.organizationId;
    const email = dto.email.toLowerCase();
    return this.tx.run(async (db) => {
      const existing = await this.unsubscribes.findByEmail(orgId, email, db);
      const row = existing
        ? await this.unsubscribes.update(orgId, existing.id, { reason: dto.reason ?? existing.reason }, db)
        : await this.unsubscribes.create(orgId, { email, clientId: dto.clientId ?? null, contactId: dto.contactId ?? null, leadId: dto.leadId ?? null, reason: dto.reason ?? null, source: 'manual', token: this.buildToken(orgId, email) }, db);
      if (!existing) await this.audit.record({ actor: user, action: 'create', entityType: null, entityId: row.id, after: row }, db);
      return toUnsubscribeDto(row);
    });
  }

  /** Re-subscribes: soft-deletes the suppression row so future sends to this address are allowed again. */
  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const before = await this.unsubscribes.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'delete', entityType: null, entityId: id, before }, db);
    });
  }

  /** Verifies the stateless token and records (or confirms) the unsubscribe. Used by both the public GET (one-click) and POST (confirm) routes. */
  async confirm(token: string): Promise<UnsubscribeConfirmationDto> {
    const payload = verifyUnsubscribeToken(token, this.hmacSecret);
    if (!payload) return { unsubscribed: false, email: '' };
    const email = payload.email.toLowerCase();
    await this.tx.run(async (db) => {
      const existing = await this.unsubscribes.findByEmail(payload.orgId, email, db);
      if (!existing) {
        await this.unsubscribes.create(payload.orgId, { email, source: 'link', token }, db);
      }
    });
    return { unsubscribed: true, email };
  }
}
