import { computeChecklistProgress, stageForProgress } from './onboarding.progress';

describe('computeChecklistProgress', () => {
  it('counts completed and skipped as done', () => {
    expect(computeChecklistProgress(['completed', 'skipped', 'pending', 'in_progress'])).toEqual({
      total: 4,
      done: 2,
      percent: 50,
      started: true,
    });
  });

  it('is 0% / not started for all-pending and empty checklists', () => {
    expect(computeChecklistProgress(['pending', 'pending'])).toMatchObject({ percent: 0, started: false });
    expect(computeChecklistProgress([])).toEqual({ total: 0, done: 0, percent: 0, started: false });
  });

  it('rounds to whole percentages', () => {
    expect(computeChecklistProgress(['completed', 'pending', 'pending']).percent).toBe(33);
    expect(computeChecklistProgress(['completed', 'completed', 'pending']).percent).toBe(67);
  });
});

describe('stageForProgress', () => {
  const stage = (percent: number, started = true, total = 5) => stageForProgress({ total, percent, started });

  it('maps progress to stages', () => {
    expect(stage(0, false)).toBe('not_started');
    expect(stage(0, true)).toBe('kickoff'); // something in progress, nothing done yet
    expect(stage(20)).toBe('kickoff');
    expect(stage(40)).toBe('collecting_assets');
    expect(stage(60)).toBe('access_setup');
    expect(stage(80)).toBe('access_setup');
    expect(stage(90)).toBe('in_review');
    expect(stage(100)).toBe('completed');
  });

  it('never reports completed for an empty checklist', () => {
    expect(stage(100, true, 0)).not.toBe('completed');
  });
});
