import { Injectable } from '@nestjs/common';
import type { RiskLevel } from '@prisma/client';
import type { Db } from '../../common/prisma/prisma.types';
import { ProjectsRepository } from './projects.repository';

export interface RiskInputs {
  /** Days until dueDate; negative means already overdue. `null` when the project has no dueDate. */
  daysUntilDue: number | null;
  /** 0-100 current progress. */
  progressPercent: number;
  /** 0-100 progress a linear plan would expect by now (elapsed / total duration). `null` with no start+due. */
  expectedProgressPercent: number | null;
  status: string;
}

/**
 * Pure: risk from how far progress is behind the time already elapsed, and how close the
 * due date is. A project with no due date (or already completed/cancelled) is never at risk:
 *  - high:   overdue (daysUntilDue < 0) and not done, OR due within 3 days and badly behind plan
 *  - medium: due within 7 days and behind plan, or behind plan by >= 25 points
 *  - low:    due within 14 days and somewhat behind plan (>= 10 points)
 *  - none:   otherwise (on track, no due date, or terminal status)
 */
export function computeProjectRisk(input: RiskInputs): RiskLevel {
  if (input.status === 'completed' || input.status === 'cancelled') return 'none';
  if (input.daysUntilDue === null) return 'none';
  const behindBy = input.expectedProgressPercent === null ? 0 : Math.max(0, input.expectedProgressPercent - input.progressPercent);

  if (input.daysUntilDue < 0) return 'high';
  if (input.daysUntilDue <= 3 && behindBy >= 15) return 'high';
  if (input.daysUntilDue <= 7 && behindBy >= 10) return 'medium';
  if (behindBy >= 25) return 'medium';
  if (input.daysUntilDue <= 14 && behindBy >= 10) return 'low';
  if (behindBy >= 10) return 'low';
  return 'none';
}

/** Pure: expected progress (0-100) a linear plan would be at today, or `null` without both dates. */
export function expectedProgress(startDate: Date | null, dueDate: Date | null, now: Date): number | null {
  if (!startDate || !dueDate) return null;
  const total = dueDate.getTime() - startDate.getTime();
  if (total <= 0) return 100;
  const elapsed = now.getTime() - startDate.getTime();
  return Math.max(0, Math.min(100, (elapsed / total) * 100));
}

export function daysUntil(dueDate: Date | null, now: Date): number | null {
  if (!dueDate) return null;
  return Math.floor((dueDate.getTime() - now.getTime()) / 86_400_000);
}

/** Recomputes and persists `projects.risk_level` / `risk_computed_at`. Call inside the writer's transaction. */
@Injectable()
export class ProjectRiskService {
  constructor(private readonly projects: ProjectsRepository) {}

  async recalculate(orgId: string, projectId: string, db: Db, now: Date = new Date()): Promise<RiskLevel | null> {
    const project = await this.projects.findOne(orgId, projectId, db);
    if (!project) return null;
    const risk = computeProjectRisk({
      daysUntilDue: daysUntil(project.dueDate, now),
      progressPercent: project.progressPercent,
      expectedProgressPercent: expectedProgress(project.startDate, project.dueDate, now),
      status: project.status,
    });
    if (project.riskLevel !== risk) await this.projects.update(orgId, projectId, { riskLevel: risk, riskComputedAt: now }, db);
    else await this.projects.update(orgId, projectId, { riskComputedAt: now }, db);
    return risk;
  }
}
