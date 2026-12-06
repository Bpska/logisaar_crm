import { Injectable } from '@nestjs/common';
import type { LeadScoreBreakdown } from '@logisaar/shared-types';
import type { Db } from '../../common/prisma/prisma.types';
import { computeLeadScore } from './lib/scoring';
import type { LeadRow } from './leads.repository';
import { LeadActivitiesRepository, LeadsRepository } from './leads.repository';

/** Recomputes leads.score from the weighted formula in lib/scoring.ts. */
@Injectable()
export class LeadScoringService {
  constructor(
    private readonly leads: LeadsRepository,
    private readonly activities: LeadActivitiesRepository,
  ) {}

  async breakdown(orgId: string, lead: LeadRow, db?: Db): Promise<LeadScoreBreakdown> {
    const counts = await this.activities.countByType(orgId, lead.id, db);
    return computeLeadScore({
      source: lead.source,
      estimatedValue: lead.estimatedValue?.toString() ?? null,
      email: lead.email,
      phone: lead.phone,
      companyName: lead.companyName,
      serviceInterest: lead.serviceInterest,
      lastContactedAt: lead.lastContactedAt,
      activityCounts: counts,
    });
  }

  /** Updates the stored score when it changed; returns the (possibly updated) row + breakdown. */
  async recalculate(orgId: string, lead: LeadRow, db?: Db): Promise<{ lead: LeadRow; breakdown: LeadScoreBreakdown }> {
    const breakdown = await this.breakdown(orgId, lead, db);
    if (breakdown.score === lead.score) return { lead, breakdown };
    const updated = await this.leads.update(orgId, lead.id, { score: breakdown.score }, db);
    return { lead: updated, breakdown };
  }
}
