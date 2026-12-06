import { Injectable } from '@nestjs/common';
import { PERMISSIONS } from '@logisaar/shared-types';
import type { Permission } from '@logisaar/shared-types';
import { PrincipalService } from '../auth/principal.service';
import type { RequestUser } from '../../common/types/request-user';
import { hashApiKey, looksLikeApiKey } from './api-key.crypto';
import { ApiKeysRepository } from './api-keys.repository';

const ALL_PERMISSIONS = PERMISSIONS as readonly Permission[];

/**
 * Authenticates `Authorization: Bearer lsk_...` requests as an alternative to a JWT.
 * Additive: `JwtAuthGuard` only calls this when the bearer token looks like an API key,
 * so the normal JWT flow is unaffected. The resulting RequestUser is the key's creator,
 * with permissions narrowed to the key's scopes (never wider than the creator currently holds).
 */
@Injectable()
export class ApiKeyAuthService {
  constructor(
    private readonly keys: ApiKeysRepository,
    private readonly principals: PrincipalService,
  ) {}

  isApiKey(bearerToken: string): boolean {
    return looksLikeApiKey(bearerToken);
  }

  async authenticate(fullKey: string): Promise<RequestUser | null> {
    const row = await this.keys.findByHash(hashApiKey(fullKey));
    if (!row || !row.createdById) return null;
    const user = await this.principals.load(row.createdById, row.organizationId);
    if (!user) return null;
    const scoped = row.scopes.includes('full') ? user.permissions : (row.scopes.filter((s) => ALL_PERMISSIONS.includes(s as Permission) && user.permissions.includes(s as Permission)) as Permission[]);
    this.keys.touchLastUsed(row.id).catch(() => undefined);
    // Keep the creator's real id/org (so audit_logs.actor_id stays a valid FK) and narrow permissions only.
    return { ...user, permissions: scoped };
  }
}
