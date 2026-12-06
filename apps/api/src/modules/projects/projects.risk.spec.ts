import { computeProjectRisk, daysUntil, expectedProgress } from './projects.risk';

describe('computeProjectRisk', () => {
  it('is none for a completed/cancelled project regardless of dates', () => {
    expect(computeProjectRisk({ daysUntilDue: -10, progressPercent: 0, expectedProgressPercent: 100, status: 'completed' })).toBe('none');
    expect(computeProjectRisk({ daysUntilDue: -10, progressPercent: 0, expectedProgressPercent: 100, status: 'cancelled' })).toBe('none');
  });

  it('is none when there is no due date', () => {
    expect(computeProjectRisk({ daysUntilDue: null, progressPercent: 0, expectedProgressPercent: null, status: 'in_progress' })).toBe('none');
  });

  it('is high when already overdue and not terminal', () => {
    expect(computeProjectRisk({ daysUntilDue: -1, progressPercent: 90, expectedProgressPercent: 100, status: 'in_progress' })).toBe('high');
  });

  it('is high when due very soon and badly behind plan', () => {
    expect(computeProjectRisk({ daysUntilDue: 2, progressPercent: 30, expectedProgressPercent: 80, status: 'in_progress' })).toBe('high');
  });

  it('is medium when due within a week and behind plan', () => {
    expect(computeProjectRisk({ daysUntilDue: 5, progressPercent: 40, expectedProgressPercent: 55, status: 'in_progress' })).toBe('medium');
  });

  it('is medium when badly behind plan even with a distant due date', () => {
    expect(computeProjectRisk({ daysUntilDue: 60, progressPercent: 10, expectedProgressPercent: 40, status: 'in_progress' })).toBe('medium');
  });

  it('is low for a mild lag', () => {
    expect(computeProjectRisk({ daysUntilDue: 10, progressPercent: 40, expectedProgressPercent: 52, status: 'in_progress' })).toBe('low');
  });

  it('is none when on or ahead of plan with a comfortable due date', () => {
    expect(computeProjectRisk({ daysUntilDue: 30, progressPercent: 60, expectedProgressPercent: 50, status: 'in_progress' })).toBe('none');
  });
});

describe('expectedProgress', () => {
  it('is null without both start and due dates', () => {
    expect(expectedProgress(null, new Date('2026-01-10'), new Date('2026-01-05'))).toBeNull();
    expect(expectedProgress(new Date('2026-01-01'), null, new Date('2026-01-05'))).toBeNull();
  });

  it('is proportional to elapsed time', () => {
    const start = new Date('2026-01-01T00:00:00Z');
    const due = new Date('2026-01-11T00:00:00Z'); // 10 days
    const now = new Date('2026-01-06T00:00:00Z'); // 5 days elapsed
    expect(expectedProgress(start, due, now)).toBeCloseTo(50, 5);
  });

  it('clamps to 100 when already past due', () => {
    const start = new Date('2026-01-01T00:00:00Z');
    const due = new Date('2026-01-05T00:00:00Z');
    const now = new Date('2026-02-01T00:00:00Z');
    expect(expectedProgress(start, due, now)).toBe(100);
  });
});

describe('daysUntil', () => {
  it('is null without a due date', () => {
    expect(daysUntil(null, new Date())).toBeNull();
  });

  it('counts whole days, negative when overdue', () => {
    const now = new Date('2026-01-01T00:00:00Z');
    expect(daysUntil(new Date('2026-01-04T00:00:00Z'), now)).toBe(3);
    expect(daysUntil(new Date('2025-12-30T00:00:00Z'), now)).toBe(-2);
  });
});
