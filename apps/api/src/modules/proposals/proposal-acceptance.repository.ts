import { Injectable } from '@nestjs/common';
import type { Prisma, ServiceType } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';

export const ACCEPT_TEMPLATE_INCLUDE = {
  templateTasks: { where: { deletedAt: null }, orderBy: { position: 'asc' } },
} as const satisfies Prisma.ProjectTemplateInclude;
export type AcceptTemplateRow = Prisma.ProjectTemplateGetPayload<{ include: typeof ACCEPT_TEMPLATE_INCLUDE }>;

/**
 * Writes done when a proposal is accepted from its public link: client (from the lead),
 * project + milestones + tasks (from the matching project template). Every query is
 * scoped by organization_id and deleted_at itself (custom repository, see CONTRIBUTING-MODULES).
 * Projects / tasks are written here rather than through ProjectsService because that
 * service opens its own transaction and needs a staff actor.
 */
@Injectable()
export class ProposalAcceptanceRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * The project template for this proposal: an active template of the first line's service,
   * else of any service of the deal's service type, else null (blank project).
   */
  async findTemplate(orgId: string, serviceIds: readonly string[], serviceType: ServiceType | null, db: Db = this.prisma): Promise<AcceptTemplateRow | null> {
    const base = { organizationId: orgId, deletedAt: null, isActive: true } as const;
    for (const serviceId of serviceIds) {
      const t = await db.projectTemplate.findFirst({ where: { ...base, serviceId }, include: ACCEPT_TEMPLATE_INCLUDE, orderBy: { createdAt: 'asc' } });
      if (t) return t;
    }
    if (serviceType) {
      return db.projectTemplate.findFirst({
        where: { ...base, service: { type: serviceType, deletedAt: null } },
        include: ACCEPT_TEMPLATE_INCLUDE,
        orderBy: { createdAt: 'asc' },
      });
    }
    return null;
  }

  /** First live service of a type (used as the project service when no line names one). */
  async serviceIdOfType(orgId: string, type: ServiceType, db: Db = this.prisma): Promise<string | null> {
    const s = await db.service.findFirst({ where: { organizationId: orgId, deletedAt: null, type }, orderBy: { createdAt: 'asc' }, select: { id: true } });
    return s?.id ?? null;
  }

  createClient(orgId: string, data: Omit<Prisma.ClientUncheckedCreateInput, 'organizationId'>, db: Db) {
    return db.client.create({ data: { ...data, organizationId: orgId } });
  }

  /** Marks the lead converted into `clientId` (only when it has not been converted yet). */
  async markLeadConverted(orgId: string, leadId: string, clientId: string, db: Db): Promise<void> {
    await db.lead.updateMany({
      where: { id: leadId, organizationId: orgId, deletedAt: null, convertedClientId: null },
      data: { convertedClientId: clientId, convertedAt: new Date(), status: 'won' },
    });
  }

  createProject(orgId: string, data: Omit<Prisma.ProjectUncheckedCreateInput, 'organizationId'>, db: Db) {
    return db.project.create({ data: { ...data, organizationId: orgId } });
  }

  async addProjectMember(orgId: string, projectId: string, userId: string, db: Db): Promise<void> {
    await db.projectMember.create({ data: { organizationId: orgId, projectId, userId, role: 'manager' } });
  }

  createMilestone(orgId: string, data: Omit<Prisma.MilestoneUncheckedCreateInput, 'organizationId'>, db: Db) {
    return db.milestone.create({ data: { ...data, organizationId: orgId } });
  }

  async createTasks(orgId: string, projectId: string, rows: Omit<Prisma.TaskCreateManyInput, 'organizationId' | 'projectId'>[], db: Db): Promise<number> {
    if (!rows.length) return 0;
    const res = await db.task.createMany({ data: rows.map((r) => ({ ...r, organizationId: orgId, projectId, status: 'todo' as const })) });
    return res.count;
  }

  /** Users to notify about an accepted / viewed proposal: the creator and the deal owner (deduplicated). */
  recipients(createdById: string | null, dealOwnerId: string | null | undefined): string[] {
    return [...new Set([createdById, dealOwnerId].filter((v): v is string => !!v))];
  }
}
