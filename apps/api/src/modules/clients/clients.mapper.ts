import { decimalToString, isoOrNull, toUserRef } from '../../common/mapping/serialize';
import type { ClientOverviewResponseDto, ClientResponseDto } from './dto/client.dto';
import type { ClientOverviewStats, ClientRow } from './clients.repository';

export function toClientDto(row: ClientRow): ClientResponseDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    companyId: row.companyId,
    company: row.company,
    accountManagerId: row.accountManagerId,
    accountManager: toUserRef(row.accountManager),
    name: row.name,
    industry: row.industry,
    email: row.email,
    phone: row.phone,
    website: row.website,
    status: row.status,
    onboardingStage: row.onboardingStage,
    healthScore: row.healthScore,
    contractStart: isoOrNull(row.contractStart),
    contractEnd: isoOrNull(row.contractEnd),
    gstin: row.gstin,
    pan: row.pan,
    stateCode: row.stateCode,
    placeOfSupply: row.placeOfSupply,
    billingAddress: row.billingAddress,
    city: row.city,
    state: row.state,
    country: row.country,
    pincode: row.pincode,
    portalEnabled: row.portalEnabled,
    churnedAt: isoOrNull(row.churnedAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const DONE_ITEM = new Set(['completed', 'skipped']);

export function toClientOverviewDto(row: ClientRow, s: ClientOverviewStats): ClientOverviewResponseDto {
  const totalItems = s.onboardingItems.length;
  const completedItems = s.onboardingItems.filter((i) => DONE_ITEM.has(i.status)).length;
  const progressPercent =
    totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : row.onboardingStage === 'completed' ? 100 : 0;
  return {
    client: toClientDto(row),
    healthScore: row.healthScore,
    onboarding: { stage: s.checklist?.stage ?? row.onboardingStage, progressPercent, completedItems, totalItems },
    projects: s.projects.map((p) => {
      const start = p.startDate ? new Date(p.startDate).getTime() : null;
      const due = p.dueDate ? new Date(p.dueDate).getTime() : null;
      const now = Date.now();
      const completed = p.completedAt ? new Date(p.completedAt).getTime() : null;

      let daysRemaining: number | null = null;
      let daysTotal: number | null = null;
      let daysTaken: number | null = null;
      let isOverdue = false;

      if (due) {
        const diff = Math.ceil((due - now) / (1000 * 60 * 60 * 24));
        daysRemaining = diff;
        if (diff < 0 && p.status !== 'completed' && p.status !== 'cancelled') {
          isOverdue = true;
        }
      }
      if (start && due) {
        daysTotal = Math.max(1, Math.round((due - start) / (1000 * 60 * 60 * 24)));
      }
      if (start && completed) {
        daysTaken = Math.max(1, Math.round((completed - start) / (1000 * 60 * 60 * 24)));
      }

      return {
        id: p.id,
        name: p.name,
        code: p.code,
        status: p.status,
        progressPercent: p.progressPercent,
        budget: decimalToString(p.budget),
        startDate: isoOrNull(p.startDate),
        dueDate: isoOrNull(p.dueDate),
        completedAt: isoOrNull(p.completedAt),
        daysRemaining,
        daysTotal,
        daysTaken,
        isOverdue,
        openTasks: p._count.tasks,
      };
    }),
    openTasks: s.openTasks,
    outstandingBalance: decimalToString(s.outstanding._sum.balanceDue) ?? '0.00',
    totalInvoiced: decimalToString(s.billed._sum.total) ?? '0.00',
    totalPaid: decimalToString(s.billed._sum.amountPaid) ?? '0.00',
    latestMessages: s.latestMessages.map((m) => ({
      id: m.id,
      conversationId: m.conversationId,
      channel: m.channel,
      direction: m.direction,
      status: m.status,
      subject: m.subject,
      preview: m.body ? m.body.slice(0, 160) : null,
      createdAt: m.createdAt.toISOString(),
    })),
    lastContactAt: isoOrNull(s.lastConversation._max.lastMessageAt),
  };
}
