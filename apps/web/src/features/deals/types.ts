import type { Deal, Money } from '@/types';

/** Deal as returned by /deals (fields the Kanban + drawer need beyond the shared `Deal`). */
export interface KanbanDeal extends Deal {
  position: number;
  weightedValueInr?: Money;
  serviceType?: string | null;
  company?: { id: string; name: string } | null;
  contact?: { id: string; name: string } | null;
  wonAt?: string | null;
  lostAt?: string | null;
  lostReason?: string | null;
  createdAt?: string;
  stage?: { id: string; name: string; probability: number; isWon: boolean; isLost: boolean; color?: string | null };
}

export interface KanbanStage {
  id: string;
  name: string;
  position: number;
  probability?: number;
  isWon?: boolean;
  isLost?: boolean;
  color?: string | null;
}
