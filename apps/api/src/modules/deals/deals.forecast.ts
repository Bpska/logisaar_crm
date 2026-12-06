import { Prisma } from '@prisma/client';
import type { PipelineSummaryResponseDto, PipelineSummaryStageDto } from './dto/deal.dto';

const D = Prisma.Decimal;

/** Pure: weighted deal value = valueInr x probability / 100, rounded half-up to paise. Probability is clamped to 0-100. */
export function weightedValue(valueInr: Prisma.Decimal.Value, probability: number): Prisma.Decimal {
  const p = Math.min(100, Math.max(0, Number.isFinite(probability) ? probability : 0));
  return new D(valueInr).mul(p).div(100).toDecimalPlaces(2, D.ROUND_HALF_UP);
}

export interface SummaryStage {
  id: string;
  name: string;
  position: number;
  probability: number;
  isWon: boolean;
  isLost: boolean;
  color: string | null;
}

export interface SummaryDeal {
  stageId: string;
  status: 'open' | 'won' | 'lost';
  valueInr: Prisma.Decimal.Value;
  probability: number;
}

/**
 * Pure: value per stage (count, raw, weighted) plus the open pipeline forecast.
 * Every stage of the pipeline is present (zeroes for empty columns), in stage order.
 */
export function summarizePipeline(pipelineId: string | null, stages: readonly SummaryStage[], deals: readonly SummaryDeal[]): PipelineSummaryResponseDto {
  const byStage = new Map<string, { count: number; value: Prisma.Decimal; weighted: Prisma.Decimal }>();
  for (const s of stages) byStage.set(s.id, { count: 0, value: new D(0), weighted: new D(0) });
  let openCount = 0;
  let openValue = new D(0);
  let forecast = new D(0);
  let wonValue = new D(0);
  for (const d of deals) {
    const w = weightedValue(d.valueInr, d.probability);
    const agg = byStage.get(d.stageId);
    if (agg) {
      agg.count += 1;
      agg.value = agg.value.add(d.valueInr);
      agg.weighted = agg.weighted.add(w);
    }
    if (d.status === 'open') {
      openCount += 1;
      openValue = openValue.add(d.valueInr);
      forecast = forecast.add(w);
    } else if (d.status === 'won') {
      wonValue = wonValue.add(d.valueInr);
    }
  }
  const out: PipelineSummaryStageDto[] = [...stages]
    .sort((a, b) => a.position - b.position)
    .map((s) => {
      const agg = byStage.get(s.id)!;
      return {
        stageId: s.id,
        name: s.name,
        position: s.position,
        probability: s.probability,
        isWon: s.isWon,
        isLost: s.isLost,
        color: s.color,
        count: agg.count,
        valueInr: agg.value.toFixed(2),
        weightedValueInr: agg.weighted.toFixed(2),
      };
    });
  return {
    pipelineId,
    stages: out,
    openCount,
    openValueInr: openValue.toFixed(2),
    weightedForecastInr: forecast.toFixed(2),
    wonValueInr: wonValue.toFixed(2),
  };
}
