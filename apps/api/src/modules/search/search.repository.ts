import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { tenantScope } from '../../common/repository/soft-delete';
import type { SearchQuery } from './search-query.builder';

/** One raw hit, before URL/title mapping. */
export interface SearchHit {
  id: string;
  title: string;
  subtitle: string | null;
  clientId?: string | null;
  leadId?: string | null;
  projectId?: string | null;
  conversationId?: string | null;
}

const join = (...parts: (string | null | undefined)[]) => parts.filter((p) => p && p.trim()).join(' · ') || null;

/**
 * Runs the planned per-entity searches. Every query is wrapped in `tenantScope` (organizationId +
 * deletedAt IS NULL) here, so the builder's where can never widen the tenant; related rows used for
 * display are filtered for soft-deletes too.
 */
@Injectable()
export class SearchRepository {
  constructor(private readonly prisma: PrismaService) {}

  async run(orgId: string, query: SearchQuery, take: number): Promise<SearchHit[]> {
    const db = this.prisma;
    switch (query.type) {
      case 'lead': {
        const rows = await db.lead.findMany({
          where: tenantScope<Prisma.LeadWhereInput>(orgId, query.where),
          select: { id: true, name: true, companyName: true, email: true, status: true },
          orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
          take,
        });
        return rows.map((r) => ({ id: r.id, title: r.name, subtitle: join(r.companyName, r.email, r.status.replace(/_/g, ' ')) }));
      }
      case 'client': {
        const rows = await db.client.findMany({
          where: tenantScope<Prisma.ClientWhereInput>(orgId, query.where),
          select: { id: true, name: true, email: true, status: true },
          orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
          take,
        });
        return rows.map((r) => ({ id: r.id, title: r.name, subtitle: join(r.email, r.status) }));
      }
      case 'contact': {
        const rows = await db.contact.findMany({
          where: tenantScope<Prisma.ContactWhereInput>(orgId, query.where),
          select: { id: true, firstName: true, lastName: true, email: true, designation: true, clientId: true, leadId: true, client: { select: { name: true, deletedAt: true } } },
          orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
          take,
        });
        return rows.map((r) => ({
          id: r.id,
          title: [r.firstName, r.lastName].filter(Boolean).join(' '),
          subtitle: join(r.designation, r.client && !r.client.deletedAt ? r.client.name : null, r.email),
          clientId: r.clientId,
          leadId: r.leadId,
        }));
      }
      case 'project': {
        const rows = await db.project.findMany({
          where: tenantScope<Prisma.ProjectWhereInput>(orgId, query.where),
          select: { id: true, name: true, code: true, status: true, client: { select: { name: true } } },
          orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
          take,
        });
        return rows.map((r) => ({ id: r.id, title: r.code ? `${r.name} (${r.code})` : r.name, subtitle: join(r.client.name, r.status.replace(/_/g, ' ')) }));
      }
      case 'task': {
        const rows = await db.task.findMany({
          where: tenantScope<Prisma.TaskWhereInput>(orgId, query.where),
          select: { id: true, title: true, status: true, projectId: true, project: { select: { name: true, deletedAt: true } } },
          orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
          take,
        });
        return rows.map((r) => ({
          id: r.id,
          title: r.title,
          subtitle: join(r.project && !r.project.deletedAt ? r.project.name : null, r.status.replace(/_/g, ' ')),
          projectId: r.projectId,
        }));
      }
      case 'invoice': {
        const rows = await db.invoice.findMany({
          where: tenantScope<Prisma.InvoiceWhereInput>(orgId, query.where),
          select: { id: true, invoiceNumber: true, status: true, total: true, client: { select: { name: true } } },
          orderBy: [{ issueDate: 'desc' }, { id: 'asc' }],
          take,
        });
        return rows.map((r) => ({ id: r.id, title: r.invoiceNumber, subtitle: join(r.client.name, r.status.replace(/_/g, ' '), `INR ${r.total.toFixed(2)}`) }));
      }
      case 'message': {
        const rows = await db.message.findMany({
          where: tenantScope<Prisma.MessageWhereInput>(orgId, query.where),
          select: { id: true, subject: true, body: true, channel: true, direction: true, conversationId: true, createdAt: true },
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          take,
        });
        return rows.map((r) => ({
          id: r.id,
          title: r.subject || snippet(r.body) || `${r.channel} message`,
          subtitle: join(`${r.channel} ${r.direction}`, r.subject ? snippet(r.body) : null, r.createdAt.toISOString().slice(0, 10)),
          conversationId: r.conversationId,
        }));
      }
    }
  }
}

function snippet(body: string | null, max = 80): string | null {
  if (!body) return null;
  const s = body.replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s || null;
}
