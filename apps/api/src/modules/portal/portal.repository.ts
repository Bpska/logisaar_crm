import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { USER_REF_SELECT } from '../../common/mapping/serialize';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';

export const PORTAL_PROJECT_INCLUDE = {
  service: { select: { id: true, name: true } },
  manager: { select: USER_REF_SELECT },
  milestones: { where: { deletedAt: null }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] },
} as const satisfies Prisma.ProjectInclude;
export type PortalProjectRow = Prisma.ProjectGetPayload<{ include: typeof PORTAL_PROJECT_INCLUDE }>;

export const PORTAL_FILE_INCLUDE = { uploadedBy: { select: USER_REF_SELECT } } as const satisfies Prisma.FileInclude;
export type PortalFileRow = Prisma.FileGetPayload<{ include: typeof PORTAL_FILE_INCLUDE }>;

export const PORTAL_APPROVAL_INCLUDE = {
  project: { select: { id: true, name: true, managerId: true, clientId: true } },
} as const satisfies Prisma.MilestoneInclude;
export type PortalApprovalRow = Prisma.MilestoneGetPayload<{ include: typeof PORTAL_APPROVAL_INCLUDE }>;

export const PORTAL_PROJECT_SORTABLE = ['createdAt', 'name', 'dueDate', 'status', 'progressPercent'] as const satisfies readonly (keyof Prisma.ProjectOrderByWithRelationInput)[];
export const PORTAL_FILE_SORTABLE = ['createdAt', 'originalName', 'sizeBytes'] as const satisfies readonly (keyof Prisma.FileOrderByWithRelationInput)[];
export const PORTAL_APPROVAL_SORTABLE = ['updatedAt', 'createdAt', 'dueDate', 'name'] as const satisfies readonly (keyof Prisma.MilestoneOrderByWithRelationInput)[];
export const PORTAL_SEO_REPORT_SORTABLE = ['period', 'publishedAt', 'createdAt'] as const satisfies readonly (keyof Prisma.SeoReportOrderByWithRelationInput)[];
export const APPROVAL_STATUSES = ['pending', 'approved', 'changes_requested'] as const;

/**
 * Portal data access. EVERY query takes (orgId, clientId) and filters on both plus soft-delete, on the
 * root model and the related project, so a portal user can never reach another client's rows.
 */
@Injectable()
export class PortalRepository {
  constructor(private readonly prisma: PrismaService) {}

  findClient(orgId: string, clientId: string, db: Db = this.prisma) {
    return db.client.findFirst({
      where: { id: clientId, organizationId: orgId, deletedAt: null },
      include: { accountManager: { select: USER_REF_SELECT } },
    });
  }

  findUser(orgId: string, userId: string, db: Db = this.prisma) {
    return db.user.findFirst({ where: { id: userId, organizationId: orgId, deletedAt: null }, select: { id: true, name: true, email: true } });
  }

  findOrganization(orgId: string, db: Db = this.prisma) {
    return db.organization.findFirst({
      where: { id: orgId, deletedAt: null },
      select: { name: true, logoUrl: true, primaryColor: true, portalWelcomeMessage: true },
    });
  }

  /** Unauthenticated lookup by slug, for theming the portal login/shell before the user signs in. */
  findOrganizationBySlug(slug: string, db: Db = this.prisma) {
    return db.organization.findFirst({
      where: { slug, deletedAt: null },
      select: { name: true, logoUrl: true, primaryColor: true, portalWelcomeMessage: true },
    });
  }

  private projectWhere(orgId: string, clientId: string): Prisma.ProjectWhereInput {
    return { organizationId: orgId, deletedAt: null, clientId, isClientVisible: true };
  }

  async projectsPage(orgId: string, clientId: string, args: { skip: number; take: number; orderBy: Prisma.ProjectOrderByWithRelationInput[]; q?: string }) {
    const where: Prisma.ProjectWhereInput = {
      ...this.projectWhere(orgId, clientId),
      ...(args.q ? { OR: [{ name: { contains: args.q, mode: 'insensitive' } }, { code: { contains: args.q, mode: 'insensitive' } }] } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.project.findMany({ where, include: PORTAL_PROJECT_INCLUDE, skip: args.skip, take: args.take, orderBy: args.orderBy }),
      this.prisma.project.count({ where }),
    ]);
    return { rows: rows as PortalProjectRow[], total };
  }

  private async visibleProjectIds(orgId: string, clientId: string): Promise<string[]> {
    const projects = await this.prisma.project.findMany({ where: this.projectWhere(orgId, clientId), select: { id: true } });
    return projects.map((p) => p.id);
  }

  /** Files flagged client-visible and attached to the client or to one of the client's visible projects. */
  async filesPage(orgId: string, clientId: string, args: { skip: number; take: number; orderBy: Prisma.FileOrderByWithRelationInput[]; q?: string }) {
    const projectIds = await this.visibleProjectIds(orgId, clientId);
    const where: Prisma.FileWhereInput = {
      organizationId: orgId,
      deletedAt: null,
      isClientVisible: true,
      OR: [{ entityType: 'client', entityId: clientId }, ...(projectIds.length ? [{ entityType: 'project' as const, entityId: { in: projectIds } }] : [])],
      ...(args.q ? { originalName: { contains: args.q, mode: 'insensitive' as const } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.file.findMany({ where, include: PORTAL_FILE_INCLUDE, skip: args.skip, take: args.take, orderBy: args.orderBy }),
      this.prisma.file.count({ where }),
    ]);
    return { rows: rows as PortalFileRow[], total };
  }

  private approvalWhere(orgId: string, clientId: string): Prisma.MilestoneWhereInput {
    return {
      organizationId: orgId,
      deletedAt: null,
      approvalStatus: { in: [...APPROVAL_STATUSES] },
      project: this.projectWhere(orgId, clientId),
    };
  }

  async approvalsPage(
    orgId: string,
    clientId: string,
    args: { skip: number; take: number; orderBy: Prisma.MilestoneOrderByWithRelationInput[]; statuses?: (typeof APPROVAL_STATUSES)[number][] },
  ) {
    const where: Prisma.MilestoneWhereInput = {
      AND: [this.approvalWhere(orgId, clientId), args.statuses?.length ? { approvalStatus: { in: args.statuses } } : {}],
    };
    const [rows, total] = await Promise.all([
      this.prisma.milestone.findMany({ where, include: PORTAL_APPROVAL_INCLUDE, skip: args.skip, take: args.take, orderBy: args.orderBy }),
      this.prisma.milestone.count({ where }),
    ]);
    return { rows: rows as PortalApprovalRow[], total };
  }

  findApproval(orgId: string, clientId: string, milestoneId: string, db: Db = this.prisma): Promise<PortalApprovalRow | null> {
    return db.milestone.findFirst({
      where: { AND: [this.approvalWhere(orgId, clientId), { id: milestoneId }] },
      include: PORTAL_APPROVAL_INCLUDE,
    });
  }

  /** Published SEO/marketing reports for the client, newest period first. Drafts are staff-only. */
  async seoReportsPage(orgId: string, clientId: string, args: { skip: number; take: number; orderBy: Prisma.SeoReportOrderByWithRelationInput[] }) {
    const where: Prisma.SeoReportWhereInput = { organizationId: orgId, clientId, deletedAt: null, publishedAt: { not: null } };
    const [rows, total] = await Promise.all([
      this.prisma.seoReport.findMany({ where, skip: args.skip, take: args.take, orderBy: args.orderBy }),
      this.prisma.seoReport.count({ where }),
    ]);
    return { rows, total };
  }

  /** Atomic guard: only flips a milestone that is still `pending` and belongs to the client. */
  async decide(orgId: string, clientId: string, milestoneId: string, data: Prisma.MilestoneUncheckedUpdateInput, db: Db): Promise<PortalApprovalRow | null> {
    const res = await db.milestone.updateMany({
      where: { AND: [this.approvalWhere(orgId, clientId), { id: milestoneId, approvalStatus: 'pending' }] },
      data,
    });
    return res.count === 0 ? null : this.findApproval(orgId, clientId, milestoneId, db);
  }
}
