import type { ConditionOp } from './conditions';
import { evaluateCondition, evaluateConditions, resolveField, validateConditions } from './conditions';

const lead = {
  status: 'new',
  source: 'website',
  score: 72,
  name: 'Acme Resorts Pvt Ltd',
  serviceInterest: ['seo', 'website'],
  owner: { id: 'u1' },
  nextFollowUpAt: '2026-11-10T00:00:00.000Z',
};
const ctx = { entity: lead, previous: { status: 'contacted' }, actor: { id: 'u9' } };

describe('resolveField', () => {
  it('reads from the entity by default, with explicit roots and nested paths', () => {
    expect(resolveField(ctx, 'status')).toBe('new');
    expect(resolveField(ctx, 'entity.status')).toBe('new');
    expect(resolveField(ctx, 'previous.status')).toBe('contacted');
    expect(resolveField(ctx, 'actor.id')).toBe('u9');
    expect(resolveField(ctx, 'owner.id')).toBe('u1');
    expect(resolveField(ctx, 'owner.missing.deep')).toBeUndefined();
  });
});

describe('evaluateCondition operators', () => {
  const c = (field: string, op: ConditionOp, value?: unknown) => evaluateCondition({ field, op, value }, ctx);

  it('eq / neq: case-insensitive, number-string tolerant', () => {
    expect(c('status', 'eq', 'NEW')).toBe(true);
    expect(c('score', 'eq', '72')).toBe(true);
    expect(c('status', 'eq', 'won')).toBe(false);
    expect(c('status', 'neq', 'won')).toBe(true);
    expect(c('status', 'neq', 'new')).toBe(false);
    expect(c('missing', 'eq', null)).toBe(true);
  });
  it('in: scalar in list, and any-overlap for array fields', () => {
    expect(c('source', 'in', ['website', 'referral'])).toBe(true);
    expect(c('source', 'in', ['referral'])).toBe(false);
    expect(c('serviceInterest', 'in', ['ai_agent', 'seo'])).toBe(true);
    expect(c('serviceInterest', 'in', ['ai_agent'])).toBe(false);
    expect(c('source', 'in', 'website')).toBe(false); // value must be an array
  });
  it('gt / lt: numbers, numeric strings and dates; non-comparable is false', () => {
    expect(c('score', 'gt', 50)).toBe(true);
    expect(c('score', 'gt', 72)).toBe(false);
    expect(c('score', 'lt', '80')).toBe(true);
    expect(c('nextFollowUpAt', 'lt', '2026-12-01')).toBe(true);
    expect(c('nextFollowUpAt', 'gt', '2026-12-01')).toBe(false);
    expect(c('name', 'gt', 5)).toBe(false);
    expect(c('missing', 'lt', 5)).toBe(false);
  });
  it('contains: substring (case-insensitive) and array membership', () => {
    expect(c('name', 'contains', 'resorts')).toBe(true);
    expect(c('name', 'contains', 'hotel')).toBe(false);
    expect(c('serviceInterest', 'contains', 'SEO')).toBe(true);
    expect(c('serviceInterest', 'contains', 'app')).toBe(false);
    expect(c('score', 'contains', 7)).toBe(false);
  });
  it('is_null / is_not_null treat missing, null, empty string and empty array as empty', () => {
    expect(c('ownerId', 'is_null')).toBe(true);
    expect(c('owner.id', 'is_null')).toBe(false);
    expect(c('owner.id', 'is_not_null')).toBe(true);
    expect(evaluateCondition({ field: 'tags', op: 'is_null' }, { entity: { tags: [] } })).toBe(true);
    expect(evaluateCondition({ field: 'note', op: 'is_null' }, { entity: { note: '' } })).toBe(true);
    expect(evaluateCondition({ field: 'score', op: 'is_not_null' }, { entity: { score: 0 } })).toBe(true);
  });
  it('compares against the previous values of a change event', () => {
    expect(c('previous.status', 'eq', 'contacted')).toBe(true);
  });
});

describe('evaluateConditions groups', () => {
  it('matches when conditions are empty or absent', () => {
    expect(evaluateConditions({}, ctx)).toBe(true);
    expect(evaluateConditions(undefined, ctx)).toBe(true);
    expect(evaluateConditions(null, ctx)).toBe(true);
  });
  it('all: every condition must hold', () => {
    expect(evaluateConditions({ all: [{ field: 'status', op: 'eq', value: 'new' }, { field: 'score', op: 'gt', value: 50 }] }, ctx)).toBe(true);
    expect(evaluateConditions({ all: [{ field: 'status', op: 'eq', value: 'new' }, { field: 'score', op: 'gt', value: 90 }] }, ctx)).toBe(false);
  });
  it('any: at least one must hold', () => {
    expect(evaluateConditions({ any: [{ field: 'status', op: 'eq', value: 'won' }, { field: 'score', op: 'gt', value: 50 }] }, ctx)).toBe(true);
    expect(evaluateConditions({ any: [{ field: 'status', op: 'eq', value: 'won' }, { field: 'score', op: 'gt', value: 90 }] }, ctx)).toBe(false);
  });
  it('all + any together require both groups; groups nest', () => {
    const cond = {
      all: [{ field: 'status', op: 'eq', value: 'new' }, { any: [{ field: 'source', op: 'eq', value: 'referral' }, { field: 'score', op: 'gt', value: 70 }] }],
      any: [{ field: 'serviceInterest', op: 'contains', value: 'seo' }],
    };
    expect(evaluateConditions(cond, ctx)).toBe(true);
    expect(evaluateConditions({ ...cond, any: [{ field: 'serviceInterest', op: 'contains', value: 'app' }] }, ctx)).toBe(false);
    expect(evaluateConditions({ all: [{ any: [{ field: 'source', op: 'eq', value: 'referral' }, { field: 'score', op: 'gt', value: 99 }] }] }, ctx)).toBe(false);
  });
  it('accepts a single bare condition and never matches malformed input', () => {
    expect(evaluateConditions({ field: 'status', op: 'eq', value: 'new' }, ctx)).toBe(true);
    expect(evaluateConditions('status = new', ctx)).toBe(false);
    expect(evaluateConditions({ all: 'nope' }, ctx)).toBe(false);
    expect(evaluateConditions({ all: [{ op: 'eq', value: 1 }] }, ctx)).toBe(false);
    expect(evaluateConditions({ all: [{ field: 'status', op: 'regex', value: 'n' }] }, ctx)).toBe(false);
  });
});

describe('validateConditions', () => {
  it('accepts valid trees', () => {
    expect(validateConditions({})).toEqual([]);
    expect(validateConditions({ all: [{ field: 'status', op: 'in', value: ['new'] }, { any: [{ field: 'score', op: 'gt', value: 1 }] }] })).toEqual([]);
  });
  it('reports bad ops, missing fields/values and bad shapes', () => {
    expect(validateConditions({ all: [{ field: 'x', op: 'like', value: 1 }] }).join()).toMatch(/op must be one of/);
    expect(validateConditions({ all: [{ op: 'eq', value: 1 }] }).join()).toMatch(/field is required/);
    expect(validateConditions({ all: [{ field: 'x', op: 'in', value: 'a' }] }).join()).toMatch(/array for "in"/);
    expect(validateConditions({ all: [{ field: 'x', op: 'eq' }] }).join()).toMatch(/value is required/);
    expect(validateConditions({ all: [{ field: 'ownerId', op: 'is_null' }] })).toEqual([]);
    expect(validateConditions({ all: 'x' }).join()).toMatch(/must be an array/);
    expect(validateConditions({ all: [], foo: 1 }).join()).toMatch(/unknown keys/);
  });
});
