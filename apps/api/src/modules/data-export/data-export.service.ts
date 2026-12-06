import { BadRequestException, Injectable } from '@nestjs/common';
import archiver from 'archiver';
import Papa from 'papaparse';
import type { PassThrough } from 'node:stream';
import { PassThrough as NodePassThrough } from 'node:stream';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { RequestUser } from '../../common/types/request-user';

export const EXPORTABLE_ENTITIES = ['leads', 'clients', 'deals', 'projects', 'tasks', 'invoices'] as const;
export type ExportableEntity = (typeof EXPORTABLE_ENTITIES)[number];

/** Flattens Decimal/Date/null so Papa.unparse produces plain CSV cells. */
function flat(row: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(row)) {
    if (v === null || v === undefined) out[k] = '';
    else if (v instanceof Date) out[k] = v.toISOString();
    else if (typeof v === 'object' && 'toFixed' in (v as object)) out[k] = (v as { toFixed(n: number): string }).toFixed(2);
    else if (typeof v === 'object') out[k] = JSON.stringify(v);
    else out[k] = String(v);
  }
  return out;
}

@Injectable()
export class DataExportService {
  constructor(private readonly prisma: PrismaService) {}

  private async fetch(entity: ExportableEntity, orgId: string): Promise<Record<string, unknown>[]> {
    const where = { organizationId: orgId, deletedAt: null };
    switch (entity) {
      case 'leads':
        return this.prisma.lead.findMany({
          where,
          select: { id: true, name: true, email: true, phone: true, companyName: true, source: true, serviceInterest: true, estimatedValue: true, status: true, score: true, ownerId: true, lostReason: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        });
      case 'clients':
        return this.prisma.client.findMany({
          where,
          select: { id: true, name: true, industry: true, email: true, phone: true, status: true, onboardingStage: true, healthScore: true, accountManagerId: true, gstin: true, city: true, state: true, country: true, contractStart: true, contractEnd: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        });
      case 'deals':
        return this.prisma.deal.findMany({
          where,
          select: { id: true, title: true, clientId: true, pipelineId: true, stageId: true, valueInr: true, probability: true, expectedClose: true, status: true, ownerId: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        });
      case 'projects':
        return this.prisma.project.findMany({
          where,
          select: { id: true, name: true, code: true, clientId: true, serviceId: true, status: true, startDate: true, dueDate: true, budget: true, progressPercent: true, riskLevel: true, managerId: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        });
      case 'tasks':
        return this.prisma.task.findMany({
          where,
          select: { id: true, title: true, projectId: true, assigneeId: true, status: true, priority: true, dueDate: true, estimateHours: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        });
      case 'invoices':
        return this.prisma.invoice.findMany({
          where,
          select: { id: true, invoiceNumber: true, clientId: true, projectId: true, status: true, issueDate: true, dueDate: true, subtotal: true, taxTotal: true, total: true, amountPaid: true, balanceDue: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        });
      default:
        throw new BadRequestException({ message: 'Unknown entity', details: { entity } });
    }
  }

  async toCsv(user: RequestUser, entity: string): Promise<{ csv: string; fileName: string }> {
    if (!EXPORTABLE_ENTITIES.includes(entity as ExportableEntity)) {
      throw new BadRequestException({ message: 'Unknown export entity', details: { entity, allowed: EXPORTABLE_ENTITIES } });
    }
    const rows = await this.fetch(entity as ExportableEntity, user.organizationId);
    const csv = Papa.unparse(rows.map(flat));
    return { csv, fileName: `${entity}-${new Date().toISOString().slice(0, 10)}.csv` };
  }

  /** Streams a zip containing one CSV per entity; the caller pipes this into the HTTP response. */
  async streamAllZip(user: RequestUser): Promise<PassThrough> {
    const output = new NodePassThrough();
    const archive = archiver('zip', { zlib: { level: 9 } });
    archive.on('error', (err: Error) => output.emit('error', err));
    archive.pipe(output);
    for (const entity of EXPORTABLE_ENTITIES) {
      const { csv, fileName } = await this.toCsv(user, entity);
      archive.append(csv, { name: fileName });
    }
    void archive.finalize();
    return output;
  }
}
