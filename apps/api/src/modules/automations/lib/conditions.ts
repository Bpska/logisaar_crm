/**
 * Automation condition language (pure, no I/O).
 *
 *   { all: [ {field:'status', op:'eq', value:'new'}, { any: [ {field:'score', op:'gt', value:50}, ... ] } ] }
 *
 * - A group holds `all` (AND) and/or `any` (OR); when both are present both must hold.
 * - Groups nest: any member of `all`/`any` may itself be a group.
 * - `{}` (no conditions) always matches.
 * - `is_null` / `is_not_null` test for a missing/empty field and take no `value`.
 * - `field` is a dotted path into the event: `status` means `entity.status`; the prefixes
 *   `entity.`, `previous.` and `actor.` are explicit roots.
 */
export const CONDITION_OPS = ['eq', 'neq', 'in', 'gt', 'lt', 'contains', 'is_null', 'is_not_null'] as const;
/** Operators that take no `value`. */
const UNARY_OPS: readonly string[] = ['is_null', 'is_not_null'];
export type ConditionOp = (typeof CONDITION_OPS)[number];

export interface Condition {
  field: string;
  op: ConditionOp;
  value?: unknown;
}
export interface ConditionGroup {
  all?: ConditionNode[];
  any?: ConditionNode[];
}
export type ConditionNode = Condition | ConditionGroup;

export interface ConditionContext {
  entity?: unknown;
  previous?: unknown;
  actor?: unknown;
}

const ROOTS = new Set(['entity', 'previous', 'actor']);

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function isGroup(node: unknown): node is ConditionGroup {
  return isObject(node) && ('all' in node || 'any' in node);
}

function getPath(root: unknown, segments: string[]): unknown {
  let cur: unknown = root;
  for (const s of segments) {
    if (cur === null || cur === undefined) return undefined;
    cur = (cur as Record<string, unknown>)[s];
  }
  return cur;
}

/** Resolves `status`, `entity.status`, `previous.status`, `owner.id`... against the context. */
export function resolveField(ctx: ConditionContext, field: string): unknown {
  const segments = field.split('.').filter(Boolean);
  const head = segments[0];
  if (head && ROOTS.has(head)) return getPath(ctx[head as keyof ConditionContext], segments.slice(1));
  return getPath(ctx.entity, segments);
}

const isPrimitive = (v: unknown): v is string | number | boolean => ['string', 'number', 'boolean'].includes(typeof v);

/** Loose scalar equality: `'5' eq 5`, case-insensitive strings, `null`/`undefined` equal. */
function looseEquals(a: unknown, b: unknown): boolean {
  if ((a === null || a === undefined) && (b === null || b === undefined)) return true;
  if (isPrimitive(a) && isPrimitive(b)) {
    if (typeof a === 'string' && typeof b === 'string') return a.toLowerCase() === b.toLowerCase();
    return String(a).toLowerCase() === String(b).toLowerCase();
  }
  return false;
}

function toComparable(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
    const t = Date.parse(v);
    return Number.isNaN(t) ? null : t;
  }
  return null;
}

export function evaluateCondition(cond: Condition, ctx: ConditionContext): boolean {
  const actual = resolveField(ctx, cond.field);
  switch (cond.op) {
    case 'eq':
      return looseEquals(actual, cond.value);
    case 'neq':
      return !looseEquals(actual, cond.value);
    case 'in': {
      if (!Array.isArray(cond.value)) return false;
      // An array field (e.g. serviceInterest) matches when ANY of its items is in the list.
      const items = Array.isArray(actual) ? actual : [actual];
      return items.some((item) => (cond.value as unknown[]).some((v) => looseEquals(item, v)));
    }
    case 'gt':
    case 'lt': {
      const a = toComparable(actual);
      const b = toComparable(cond.value);
      if (a === null || b === null) return false;
      return cond.op === 'gt' ? a > b : a < b;
    }
    case 'is_null':
    case 'is_not_null': {
      const empty = actual === null || actual === undefined || actual === '' || (Array.isArray(actual) && actual.length === 0);
      return cond.op === 'is_null' ? empty : !empty;
    }
    case 'contains': {
      if (typeof actual === 'string') return cond.value !== undefined && cond.value !== null && actual.toLowerCase().includes(String(cond.value).toLowerCase());
      if (Array.isArray(actual)) return actual.some((item) => looseEquals(item, cond.value));
      return false;
    }
    default:
      return false;
  }
}

/** True when the event satisfies the conditions. Empty/absent conditions match; malformed nodes never match. */
export function evaluateConditions(conditions: unknown, ctx: ConditionContext): boolean {
  if (conditions === null || conditions === undefined) return true;
  if (!isObject(conditions)) return false;
  if (!isGroup(conditions) && !('field' in conditions)) return Object.keys(conditions).length === 0;
  return evaluateNode(conditions as ConditionNode, ctx);
}

function evaluateNode(node: ConditionNode, ctx: ConditionContext): boolean {
  if (isGroup(node)) {
    if (node.all !== undefined && !(Array.isArray(node.all) && node.all.every((n) => evaluateNode(n, ctx)))) return false;
    if (node.any !== undefined && !(Array.isArray(node.any) && (node.any.length === 0 || node.any.some((n) => evaluateNode(n, ctx))))) return false;
    return true;
  }
  if (isObject(node) && typeof (node as Condition).field === 'string') return evaluateCondition(node as Condition, ctx);
  return false;
}

/** Structural validation used when saving an automation. Returns human-readable errors. */
export function validateConditions(conditions: unknown, path = 'conditions', depth = 0): string[] {
  if (conditions === undefined || conditions === null) return [];
  if (!isObject(conditions)) return [`${path} must be an object`];
  if (depth > 5) return [`${path} is nested too deeply`];
  const errors: string[] = [];
  if (isGroup(conditions)) {
    for (const key of ['all', 'any'] as const) {
      const list = conditions[key];
      if (list === undefined) continue;
      if (!Array.isArray(list)) {
        errors.push(`${path}.${key} must be an array`);
        continue;
      }
      list.forEach((node, i) => errors.push(...validateConditions(node, `${path}.${key}[${i}]`, depth + 1)));
    }
    const extra = Object.keys(conditions).filter((k) => k !== 'all' && k !== 'any');
    if (extra.length) errors.push(`${path} has unknown keys: ${extra.join(', ')}`);
    return errors;
  }
  if (Object.keys(conditions).length === 0 && depth === 0) return [];
  const c = conditions as Partial<Condition>;
  if (typeof c.field !== 'string' || !c.field.trim()) errors.push(`${path}.field is required`);
  if (!c.op || !CONDITION_OPS.includes(c.op)) errors.push(`${path}.op must be one of ${CONDITION_OPS.join(', ')}`);
  else if (c.op === 'in' && !Array.isArray(c.value)) errors.push(`${path}.value must be an array for "in"`);
  else if (c.value === undefined && !UNARY_OPS.includes(c.op)) errors.push(`${path}.value is required`);
  return errors;
}
