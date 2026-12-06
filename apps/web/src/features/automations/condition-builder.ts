import type { ConditionOp, SimpleCondition, TriggerFieldSchema } from '@/types';

/** Pure state-shaping helpers for the condition-group builder, kept separate from React so they're easy to unit test. */

export function emptyCondition(fields: TriggerFieldSchema[]): SimpleCondition {
  const first = fields[0];
  return { field: first?.field ?? '', op: (first?.ops[0] ?? 'eq') as ConditionOp, value: '' };
}

export function addCondition(list: SimpleCondition[], fields: TriggerFieldSchema[]): SimpleCondition[] {
  return [...list, emptyCondition(fields)];
}

export function removeCondition(list: SimpleCondition[], index: number): SimpleCondition[] {
  return list.filter((_, i) => i !== index);
}

export function updateCondition(list: SimpleCondition[], index: number, patch: Partial<SimpleCondition>): SimpleCondition[] {
  return list.map((c, i) => (i === index ? { ...c, ...patch } : c));
}

/** Ops that take no value; the builder hides the value input for these. */
export const UNARY_OPS: ConditionOp[] = ['is_null', 'is_not_null'];

/** Resets a condition's op (to the first op valid for the new field) and clears its value when the field changes. */
export function conditionForField(cond: SimpleCondition, field: TriggerFieldSchema | undefined): SimpleCondition {
  if (!field) return { ...cond, field: cond.field, value: '' };
  const op = field.ops.includes(cond.op) ? cond.op : (field.ops[0] ?? 'eq');
  return { ...cond, field: field.field, op, value: op === 'in' ? [] : '' };
}

/** `{ all, any }` -> the JSON shape the API's CreateAutomationDto.conditions expects (empty groups omitted). */
export function buildConditionsPayload(all: SimpleCondition[], any: SimpleCondition[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (all.length) out.all = all.map(cleanCondition);
  if (any.length) out.any = any.map(cleanCondition);
  return out;
}

function cleanCondition(c: SimpleCondition): SimpleCondition {
  if (UNARY_OPS.includes(c.op)) return { field: c.field, op: c.op };
  return c;
}

/** Splits a saved `conditions` object back into flat `all`/`any` lists for the builder (only top-level bare conditions; a hand-written nested tree falls back to empty lists and is left untouched on save unless the user rebuilds it). */
export function parseConditionsPayload(conditions: unknown): { all: SimpleCondition[]; any: SimpleCondition[] } {
  const isCondition = (n: unknown): n is SimpleCondition => !!n && typeof n === 'object' && typeof (n as SimpleCondition).field === 'string' && typeof (n as SimpleCondition).op === 'string';
  const obj = conditions && typeof conditions === 'object' ? (conditions as { all?: unknown[]; any?: unknown[] }) : {};
  const all = Array.isArray(obj.all) ? obj.all.filter(isCondition) : [];
  const any = Array.isArray(obj.any) ? obj.any.filter(isCondition) : [];
  return { all, any };
}
