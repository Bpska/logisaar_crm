import { BadRequestException, Injectable } from '@nestjs/common';
import type { PaginatedResponse, Permission } from '@logisaar/shared-types';
import { PERMISSIONS } from '@logisaar/shared-types';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, paginate } from '../../common/pagination/pagination';
import type { ListQueryDto } from '../../common/pagination/list-query.dto';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { generateApiKey } from './api-key.crypto';
import { API_KEY_SORTABLE, ApiKeysRepository } from './api-keys.repository';
import { toApiKeyDto } from './api-keys.mapper';
import type { ApiKeyResponseDto, CreateApiKeyDto, CreatedApiKeyResponseDto } from './dto/api-key.dto';

@Injectable()
export class ApiKeysService {
  constructor(
    private readonly keys: ApiKeysRepository,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  async list(user: RequestUser, query: ListQueryDto): Promise<PaginatedResponse<ApiKeyResponseDto>> {
    const { rows, total } = await this.keys.findPage(user.organizationId, {
      ...buildListArgs(query, { sortable: API_KEY_SORTABLE, defaultSort: '-createdAt' }),
    });
    return paginate(rows.map(toApiKeyDto), total, query);
  }

  create(user: RequestUser, dto: CreateApiKeyDto): Promise<CreatedApiKeyResponseDto> {
    const orgId = user.organizationId;
    const scopes = this.resolveScopes(user, dto.scopes);
    return this.tx.run(async (db) => {
      const { fullKey, keyHash, keyPrefix } = generateApiKey();
      const row = await this.keys.create(orgId, { name: dto.name, keyHash, keyPrefix, scopes, createdById: user.id }, db);
      await this.audit.record({ actor: user, action: 'api_key.create', entityType: null, entityId: row.id, after: { name: row.name, keyPrefix, scopes } }, db);
      return { ...toApiKeyDto(row), key: fullKey };
    });
  }

  revoke(user: RequestUser, id: string): Promise<void> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const before = await this.keys.findOneOrFail(orgId, id, db);
      const after = await this.keys.update(orgId, id, { revokedAt: new Date() }, db);
      await this.audit.record({ actor: user, action: 'api_key.revoke', entityType: null, entityId: id, before, after }, db);
    });
  }

  /** `["full"]` keeps a snapshot of every permission the creator held at issue time; anything else is intersected against it. */
  private resolveScopes(user: RequestUser, requested: string[] | undefined): string[] {
    if (!requested || requested.length === 0 || requested.includes('full')) return ['full'];
    const granted = new Set(user.permissions);
    const invalid = requested.filter((s) => !(PERMISSIONS as readonly string[]).includes(s));
    if (invalid.length > 0) throw new BadRequestException({ message: 'Unknown permission(s) in scopes', details: { invalid } });
    const notGranted = requested.filter((s) => !granted.has(s as Permission));
    if (notGranted.length > 0) {
      throw new BadRequestException({ message: 'Cannot grant a scope you do not hold yourself', details: { notGranted } });
    }
    return requested;
  }
}
