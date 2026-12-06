import { Injectable, Logger } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import type { IntegrationProvider, Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { EncryptionService } from '../../common/crypto/encryption.service';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import type { CreateIntegrationDto, IntegrationResponseDto, ListIntegrationsQueryDto, UpdateIntegrationDto } from './dto/integration.dto';
import { toIntegrationDto } from './integrations.mapper';
import type { IntegrationRow } from './integrations.repository';
import { INTEGRATION_SEARCH_FIELDS, INTEGRATION_SORTABLE, IntegrationsRepository } from './integrations.repository';

export interface ResolvedIntegration<T> {
  id: string;
  credentials: T;
  config: Record<string, unknown>;
  externalAccountId: string | null;
}

@Injectable()
export class IntegrationsService {
  private readonly logger = new Logger(IntegrationsService.name);

  constructor(
    private readonly integrations: IntegrationsRepository,
    private readonly encryption: EncryptionService,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  private aad(orgId: string): string {
    return `integration:${orgId}`;
  }

  /** Names of the stored secret fields (never values). Tolerates undecryptable rows. */
  private keysOf(row: IntegrationRow): string[] {
    try {
      return Object.keys(this.encryption.decryptJson<Record<string, unknown>>({ ciphertext: row.credentialsEncrypted, iv: row.iv, authTag: row.authTag }, this.aad(row.organizationId)));
    } catch {
      return [];
    }
  }

  async list(user: RequestUser, query: ListIntegrationsQueryDto): Promise<PaginatedResponse<IntegrationResponseDto>> {
    const and: Prisma.IntegrationWhereInput[] = [];
    const search = buildSearchWhere(query.q, INTEGRATION_SEARCH_FIELDS);
    if (search) and.push(search);
    if (query.provider) and.push({ provider: { in: query.provider } });
    if (query.status) and.push({ status: query.status });
    const { rows, total } = await this.integrations.findPage(user.organizationId, {
      where: and.length ? { AND: and } : {},
      ...buildListArgs(query, { sortable: INTEGRATION_SORTABLE, defaultSort: 'provider' }),
    });
    return paginate(rows.map((r) => toIntegrationDto(r, this.keysOf(r))), total, query);
  }

  async get(user: RequestUser, id: string): Promise<IntegrationResponseDto> {
    const row = await this.integrations.findOneOrFail(user.organizationId, id);
    return toIntegrationDto(row, this.keysOf(row));
  }

  create(user: RequestUser, dto: CreateIntegrationDto): Promise<IntegrationResponseDto> {
    return this.tx.run(async (db) => {
      const enc = this.encryption.encryptJson(dto.credentials, this.aad(user.organizationId));
      const row = await this.integrations.create(
        user.organizationId,
        {
          provider: dto.provider,
          name: dto.name ?? 'default',
          status: dto.status ?? 'connected',
          credentialsEncrypted: enc.ciphertext,
          iv: enc.iv,
          authTag: enc.authTag,
          config: (dto.config ?? {}) as Prisma.InputJsonObject,
          externalAccountId: dto.externalAccountId ?? null,
          connectedById: user.id,
        },
        db,
      );
      await this.audit.record({ actor: user, action: 'create', entityType: 'integration', entityId: row.id, after: row }, db);
      return toIntegrationDto(row, Object.keys(dto.credentials));
    });
  }

  update(user: RequestUser, id: string, dto: UpdateIntegrationDto): Promise<IntegrationResponseDto> {
    return this.tx.run(async (db) => {
      const before = await this.integrations.findOneOrFail(user.organizationId, id, db);
      const { credentials, config, ...rest } = dto;
      const data: Prisma.IntegrationUncheckedUpdateInput = { ...rest, ...(config ? { config: config as Prisma.InputJsonObject } : {}) };
      if (credentials) {
        const enc = this.encryption.encryptJson(credentials, this.aad(user.organizationId));
        Object.assign(data, { credentialsEncrypted: enc.ciphertext, iv: enc.iv, authTag: enc.authTag, lastError: null });
      }
      const after = await this.integrations.update(user.organizationId, id, data, db);
      await this.audit.record({ actor: user, action: 'update', entityType: 'integration', entityId: id, before, after }, db);
      return toIntegrationDto(after, credentials ? Object.keys(credentials) : this.keysOf(after));
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const before = await this.integrations.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'delete', entityType: 'integration', entityId: id, before }, db);
    });
  }

  /** Decrypts credentials for server-side use (WhatsApp send, sync...). Returns null when not connected. */
  async resolve<T extends object>(orgId: string, provider: IntegrationProvider): Promise<ResolvedIntegration<T> | null> {
    const row = await this.integrations.findConnected(orgId, provider);
    return row ? this.decrypt<T>(row) : null;
  }

  decrypt<T extends object>(row: IntegrationRow): ResolvedIntegration<T> | null {
    try {
      const credentials = this.encryption.decryptJson<T>({ ciphertext: row.credentialsEncrypted, iv: row.iv, authTag: row.authTag }, this.aad(row.organizationId));
      return { id: row.id, credentials, config: (row.config ?? {}) as Record<string, unknown>, externalAccountId: row.externalAccountId };
    } catch (e) {
      this.logger.error(`Cannot decrypt integration ${row.id}: ${(e as Error).message}`);
      return null;
    }
  }

  /** Webhook routing: provider account id -> tenant (+ decrypted credentials). */
  async resolveByExternalAccount<T extends object>(provider: IntegrationProvider, externalAccountId: string): Promise<(ResolvedIntegration<T> & { organizationId: string }) | null> {
    const row = await this.integrations.findByExternalAccount(provider, externalAccountId);
    const resolved = row ? this.decrypt<T>(row) : null;
    return row && resolved ? { ...resolved, organizationId: row.organizationId } : null;
  }

  async markSynced(orgId: string, id: string, error: string | null): Promise<void> {
    await this.integrations.update(orgId, id, { lastSyncedAt: new Date(), lastError: error, ...(error ? { status: 'error' } : {}) });
  }
}
