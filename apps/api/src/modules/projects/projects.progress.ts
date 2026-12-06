import { Injectable } from '@nestjs/common';
import type { Db } from '../../common/prisma/prisma.types';
import { ProjectsRepository } from './projects.repository';
import type { ProgressInputs } from './projects.repository';
import { ProjectRiskService } from './projects.risk';

/** Weight of task completion vs milestone completion when both exist. */
export const TASK_WEIGHT = 0.7;
export const MILESTONE_WEIGHT = 0.3;

/**
 * Pure: project progress (0-100) from its tasks and milestones.
 *  - both present: 70% task completion + 30% milestone completion
 *  - only one present: that ratio alone
 *  - neither: `null` (no basis; the stored value is left untouched)
 */
export function computeProjectProgress(input: ProgressInputs): number | null {
  const tasks = input.tasksTotal > 0 ? input.tasksDone / input.tasksTotal : null;
  const milestones = input.milestonesTotal > 0 ? input.milestonesCompleted / input.milestonesTotal : null;
  if (tasks === null && milestones === null) return null;
  const ratio =
    tasks !== null && milestones !== null ? tasks * TASK_WEIGHT + milestones * MILESTONE_WEIGHT : (tasks ?? milestones ?? 0);
  return Math.min(100, Math.max(0, Math.round(ratio * 100)));
}

/** Recomputes and persists `projects.progress_percent`. Call it inside the writer's transaction. */
@Injectable()
export class ProjectProgressService {
  constructor(
    private readonly projects: ProjectsRepository,
    private readonly risk: ProjectRiskService,
  ) {}

  /** Returns the stored percentage after recalculation. Also refreshes `riskLevel`. */
  async recalculate(orgId: string, projectId: string, db: Db): Promise<number | null> {
    const progress = computeProjectProgress(await this.projects.progressInputs(orgId, projectId, db));
    if (progress !== null) {
      const project = await this.projects.findOne(orgId, projectId, db);
      if (project && project.progressPercent !== progress) await this.projects.update(orgId, projectId, { progressPercent: progress }, db);
    }
    await this.risk.recalculate(orgId, projectId, db);
    return progress;
  }
}
