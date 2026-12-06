import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityType } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';

/** Every value of the Prisma `EntityType` enum (runtime list for `@IsIn`). */
export const ENTITY_TYPES = Object.values(EntityType) as EntityType[];

interface Countable {
  count(args: object): Promise<number>;
}

/**
 * Tenant-scoped existence check for polymorphic (entityType, entityId) references used by
 * notes, tags and custom fields. Always scoped to `organizationId` and `deletedAt IS NULL`.
 */
@Injectable()
export class EntityRefsService {
  constructor(private readonly prisma: PrismaService) {}

  private delegate(db: Db, type: EntityType): Countable | null {
    const d = db as unknown as Record<string, Countable>;
    const map: Record<EntityType, string> = {
      organization: 'organization',
      user: 'user',
      lead: 'lead',
      contact: 'contact',
      company: 'company',
      client: 'client',
      deal: 'deal',
      proposal: 'proposal',
      project: 'project',
      milestone: 'milestone',
      task: 'task',
      onboarding_checklist: 'onboardingChecklist',
      onboarding_item: 'onboardingItem',
      conversation: 'conversation',
      message: 'message',
      campaign: 'campaign',
      invoice: 'invoice',
      payment: 'payment',
      credit_note: 'creditNote',
      weekly_update_draft: 'weeklyUpdateDraft',
      automation: 'automation',
      integration: 'integration',
      canned_response: 'cannedResponse',
      email_sequence: 'emailSequence',
    };
    return d[map[type]] ?? null;
  }

  async exists(orgId: string, type: EntityType, id: string, db?: Db): Promise<boolean> {
    const client = db ?? this.prisma;
    if (type === 'organization') return id === orgId;
    const delegate = this.delegate(client, type);
    if (!delegate) return false;
    return (await delegate.count({ where: { id, organizationId: orgId, deletedAt: null } })) > 0;
  }

  /** Throws 400 `{ field: 'entityId' }` when the referenced record is not in the tenant. */
  async assertExists(orgId: string, type: EntityType, id: string, db?: Db): Promise<void> {
    if (!(await this.exists(orgId, type, id, db))) {
      throw new BadRequestException({ message: `${type} ${id} not found`, details: { field: 'entityId', entityType: type } });
    }
  }
}
