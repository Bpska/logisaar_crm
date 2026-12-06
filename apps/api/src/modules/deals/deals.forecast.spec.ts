import { summarizePipeline, weightedValue } from './deals.forecast';

describe('weighted deal value', () => {
  it('is value x probability / 100, rounded half-up to paise', () => {
    expect(weightedValue('1200000', 50).toFixed(2)).toBe('600000.00');
    expect(weightedValue('333.33', 33).toFixed(2)).toBe('110.00'); // 109.9989 -> 110.00
    expect(weightedValue('100.05', 50).toFixed(2)).toBe('50.03'); // 50.025 -> 50.03
  });

  it('clamps probability to 0-100', () => {
    expect(weightedValue('1000', 150).toFixed(2)).toBe('1000.00');
    expect(weightedValue('1000', -10).toFixed(2)).toBe('0.00');
    expect(weightedValue('1000', Number.NaN).toFixed(2)).toBe('0.00');
  });
});

describe('summarizePipeline', () => {
  const stages = [
    { id: 'won', name: 'Won', position: 2, probability: 100, isWon: true, isLost: false, color: null },
    { id: 'new', name: 'New', position: 0, probability: 10, isWon: false, isLost: false, color: '#94A3B8' },
    { id: 'prop', name: 'Proposal', position: 1, probability: 50, isWon: false, isLost: false, color: null },
  ];
  const deals = [
    { stageId: 'new', status: 'open' as const, valueInr: '100000', probability: 10 },
    { stageId: 'prop', status: 'open' as const, valueInr: '1200000', probability: 50 },
    { stageId: 'prop', status: 'open' as const, valueInr: '900000', probability: 60 },
    { stageId: 'won', status: 'won' as const, valueInr: '150000', probability: 100 },
  ];

  it('aggregates count / value / weighted value per stage in stage order, zero-filled', () => {
    const s = summarizePipeline('p1', stages, deals.slice(1));
    expect(s.stages.map((x) => x.stageId)).toEqual(['new', 'prop', 'won']);
    expect(s.stages[0]).toMatchObject({ count: 0, valueInr: '0.00', weightedValueInr: '0.00' });
    expect(s.stages[1]).toMatchObject({ count: 2, valueInr: '2100000.00', weightedValueInr: '1140000.00' });
  });

  it('forecasts only open deals and reports won value separately', () => {
    const s = summarizePipeline('p1', stages, deals);
    expect(s.openCount).toBe(3);
    expect(s.openValueInr).toBe('2200000.00');
    expect(s.weightedForecastInr).toBe('1150000.00');
    expect(s.wonValueInr).toBe('150000.00');
  });
});
