import { describe, expect, it } from 'vitest';
import type { SimpleCondition, TriggerFieldSchema } from '@/types';
import {
  addCondition,
  buildConditionsPayload,
  conditionForField,
  emptyCondition,
  parseConditionsPayload,
  removeCondition,
  updateCondition,
} from './condition-builder';

const SOURCE_FIELD: TriggerFieldSchema = { field: 'source', label: 'Source', type: 'string', ops: ['eq', 'neq', 'contains'], options: ['website', 'referral'] };
const SCORE_FIELD: TriggerFieldSchema = { field: 'score', label: 'Score', type: 'number', ops: ['eq', 'gt', 'lt'] };
const FIELDS = [SOURCE_FIELD, SCORE_FIELD];

describe('emptyCondition / addCondition / removeCondition / updateCondition', () => {
  it('seeds a new condition from the first field and its first op', () => {
    expect(emptyCondition(FIELDS)).toEqual({ field: 'source', op: 'eq', value: '' });
  });

  it('seeds a sane fallback when there are no fields yet', () => {
    expect(emptyCondition([])).toEqual({ field: '', op: 'eq', value: '' });
  });

  it('add/remove/update operate immutably on the list', () => {
    let list: SimpleCondition[] = [];
    list = addCondition(list, FIELDS);
    expect(list).toHaveLength(1);
    list = addCondition(list, FIELDS);
    expect(list).toHaveLength(2);
    list = updateCondition(list, 1, { field: 'score', op: 'gt', value: 50 });
    expect(list[1]).toEqual({ field: 'score', op: 'gt', value: 50 });
    expect(list[0]).toEqual({ field: 'source', op: 'eq', value: '' }); // untouched
    list = removeCondition(list, 0);
    expect(list).toEqual([{ field: 'score', op: 'gt', value: 50 }]);
  });
});

describe('conditionForField', () => {
  it('switches to the new field and keeps a still-valid op', () => {
    const cond: SimpleCondition = { field: 'source', op: 'contains', value: 'web' };
    expect(conditionForField(cond, SOURCE_FIELD)).toEqual({ field: 'source', op: 'contains', value: '' });
  });

  it('falls back to the new field\'s first op when the current op no longer applies, and clears the value', () => {
    const cond: SimpleCondition = { field: 'source', op: 'contains', value: 'web' };
    expect(conditionForField(cond, SCORE_FIELD)).toEqual({ field: 'score', op: 'eq', value: '' });
  });

  it('seeds an empty array value for the "in" operator', () => {
    const cond: SimpleCondition = { field: 'score', op: 'eq', value: 1 };
    const inField: TriggerFieldSchema = { ...SCORE_FIELD, ops: ['in', 'eq'] };
    expect(conditionForField({ ...cond, op: 'in' }, inField)).toEqual({ field: 'score', op: 'in', value: [] });
  });
});

describe('buildConditionsPayload / parseConditionsPayload round-trip', () => {
  it('omits empty groups entirely (matches the engine\'s "no conditions = always match")', () => {
    expect(buildConditionsPayload([], [])).toEqual({});
  });

  it('builds { all, any } from flat lists and strips a stray value from a unary op', () => {
    const all: SimpleCondition[] = [{ field: 'source', op: 'eq', value: 'website' }, { field: 'ownerId', op: 'is_null', value: 'ignored' }];
    const any: SimpleCondition[] = [{ field: 'score', op: 'gt', value: 70 }];
    expect(buildConditionsPayload(all, any)).toEqual({
      all: [{ field: 'source', op: 'eq', value: 'website' }, { field: 'ownerId', op: 'is_null' }],
      any: [{ field: 'score', op: 'gt', value: 70 }],
    });
  });

  it('parses a saved payload back into flat all/any lists', () => {
    const saved = { all: [{ field: 'source', op: 'eq', value: 'website' }], any: [{ field: 'score', op: 'gt', value: 70 }] };
    expect(parseConditionsPayload(saved)).toEqual({ all: saved.all, any: saved.any });
  });

  it('is defensive against a hand-written non-group or nested tree: both lists come back empty', () => {
    expect(parseConditionsPayload({ field: 'status', op: 'eq', value: 'new' })).toEqual({ all: [], any: [] });
    expect(parseConditionsPayload({ all: [{ any: [{ field: 'x', op: 'eq', value: 1 }] }] })).toEqual({ all: [], any: [] });
    expect(parseConditionsPayload(undefined)).toEqual({ all: [], any: [] });
    expect(parseConditionsPayload(null)).toEqual({ all: [], any: [] });
  });
});
