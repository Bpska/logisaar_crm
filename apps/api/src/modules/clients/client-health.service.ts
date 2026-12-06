import { Injectable, Logger } from '@nestjs/common';
import type { Db } from '../../common/prisma/prisma.types';
import { computeHealthScore } from './lib/health-score';
import { ClientsRepository } from './clients.repository';

/** Recomputes `clients.health_score` from cheap activity/task/invoice aggregates (see `lib/health-score.ts`). */
@Injectable()
export class ClientHealthService {
  private readonly logger = new Logger(ClientHealthService.name);

  constructor(private readonly clients: ClientsRepository) {}

  /** Recomputes and persists one client's score, returning the new value. */
  async recalculate(orgId: string, clientId: string, db?: Db): Promise<number> {
    const factors = await this.clients.healthFactors(orgId, clientId, db);
    const score = computeHealthScore(factors);
    await this.clients.update(orgId, clientId, { healthScore: score }, db);
    return score;
  }

  /** Recomputes every live client in the organization. Used by the nightly scheduler. */
  async recalculateAll(orgId: string): Promise<number> {
    const clients = await this.clients.findMany(orgId, { where: { status: { not: 'churned' } } });
    let updated = 0;
    for (const client of clients) {
      try {
        await this.recalculate(orgId, client.id);
        updated++;
      } catch (e) {
        this.logger.warn(`Health score recalculation failed for client ${client.id}: ${(e as Error).message}`);
      }
    }
    return updated;
  }

  /** Recomputes every live client across every organization. */
  async recalculateEverywhere(): Promise<void> {
    const orgIds = await this.clients.distinctOrganizationIds();
    for (const orgId of orgIds) {
      const updated = await this.recalculateAll(orgId);
      this.logger.log(`Recalculated health score for ${updated} client(s) in org ${orgId}`);
    }
  }
}
