import { Injectable } from '@nestjs/common';
import { PERMISSIONS, PORTAL_PERMISSIONS } from '@logisaar/shared-types';
import type { Permission } from '@logisaar/shared-types';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { RequestUser } from '../../common/types/request-user';

const KNOWN = new Set<string>(PERMISSIONS);
const PORTAL = new Set<string>(PORTAL_PERMISSIONS);

/**
 * Loads the authenticated principal (user + role + resolved permissions) from
 * the database on every request, so role changes, suspensions and deletions
 * take effect immediately rather than at token expiry.
 */
@Injectable()
export class PrincipalService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * True when the session is live (not revoked/expired). Bumps lastSeenAt at most once a minute
   * so the sessions list stays useful without a write on every request.
   */
  async touchSession(sessionId: string, userId: string): Promise<boolean> {
    const now = new Date();
    const live = await this.prisma.userSession.findFirst({
      where: { id: sessionId, userId, revokedAt: null, deletedAt: null, expiresAt: { gt: now } },
      select: { id: true, lastSeenAt: true },
    });
    if (!live) return false;
    if (now.getTime() - live.lastSeenAt.getTime() > 60_000) {
      await this.prisma.userSession.update({ where: { id: live.id }, data: { lastSeenAt: now } }).catch(() => undefined);
    }
    return true;
  }

  async load(userId: string, organizationId: string): Promise<RequestUser | null> {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        organizationId,
        deletedAt: null,
        status: 'active',
        organization: { deletedAt: null },
      },
      include: {
        organization: { select: { slug: true } },
        role: {
          select: {
            id: true,
            name: true,
            deletedAt: true,
            rolePermissions: { where: { deletedAt: null }, select: { permission: { select: { key: true } } } },
          },
        },
      },
    });
    if (!user) return null;

    const roleKeys = user.role.deletedAt ? [] : user.role.rolePermissions.map((rp) => rp.permission.key);
    // Portal users can never exceed the client-scoped allow-list, whatever their role grants.
    const permissions = roleKeys
      .filter((k) => KNOWN.has(k) && (!user.isPortalUser || PORTAL.has(k)))
      .sort() as Permission[];

    return {
      id: user.id,
      organizationId: user.organizationId,
      organizationSlug: user.organization.slug,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
      roleId: user.role.id,
      roleName: user.role.name,
      isPortalUser: user.isPortalUser,
      clientId: user.clientId,
      permissions,
    };
  }
}
