import type { CustomFieldKind, CustomReportEntityField, CustomReportFilterOp } from './types';

/** One row of the filter builder UI. `value` is the raw input text (comma-separated for `in`). */
export interface FilterRow {
  id: string;
  field: string;
  op: CustomReportFilterOp;
  value: string;
}

export const OP_LABELS: Record<CustomReportFilterOp, string> = {
  eq: 'equals',
  in: 'is one of',
  gte: '≥ (on/after)',
  lte: '≤ (on/before)',
  contains: 'contains',
};

/** Mirrors `allowedOps` in apps/api/src/modules/reports/custom-report-builder.ts. */
export function allowedOps(kind: CustomFieldKind): CustomReportFilterOp[] {
  if (kind === 'string') return ['eq', 'in', 'contains'];
  if (kind === 'uuid' || kind === 'enum') return ['eq', 'in'];
  if (kind === 'boolean') return ['eq'];
  return ['eq', 'in', 'gte', 'lte'];
}

export const isNumericKind = (kind: CustomFieldKind) => kind === 'number' || kind === 'decimal';

function coerce(kind: CustomFieldKind, raw: string): unknown {
  const v = raw.trim();
  if (kind === 'number' || kind === 'decimal') return v === '' ? v : Number(v);
  if (kind === 'boolean') return v === 'true';
  return v;
}

/**
 * Filter rows -> the API's `filters` object: `{ field: { op: value, ... } }`. Rows with no field or
 * an empty value are skipped; several rows on one field merge (e.g. a gte + lte date range).
 * Returns undefined when nothing is set.
 */
export function buildFilters(rows: FilterRow[], fields: CustomReportEntityField[]): Record<string, unknown> | undefined {
  const byName = new Map(fields.map((f) => [f.name, f]));
  const out: Record<string, Record<string, unknown>> = {};
  for (const r of rows) {
    const f = byName.get(r.field);
    if (!f || r.value.trim() === '') continue;
    const value =
      r.op === 'in'
        ? r.value
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
            .map((s) => coerce(f.kind, s))
        : coerce(f.kind, r.value);
    if (Array.isArray(value) && value.length === 0) continue;
    out[r.field] = { ...(out[r.field] ?? {}), [r.op]: value };
  }
  return Object.keys(out).length ? out : undefined;
}

let seq = 0;
export const newFilterRow = (field = '', op: CustomReportFilterOp = 'eq'): FilterRow => ({ id: `f${++seq}`, field, op, value: '' });

const toText = (v: unknown): string => {
  if (Array.isArray(v)) return v.map(toText).join(', ');
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return v.slice(0, 10);
  return v === null || v === undefined ? '' : String(v);
};

/** Saved `filters` object -> filter rows (inverse of buildFilters; plain values become `eq`). */
export function parseFilters(filters: Record<string, unknown> | null | undefined): FilterRow[] {
  if (!filters) return [];
  const rows: FilterRow[] = [];
  const ops = new Set<string>(['eq', 'in', 'gte', 'lte', 'contains']);
  for (const [field, raw] of Object.entries(filters)) {
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (const [op, v] of Object.entries(raw as Record<string, unknown>)) {
        if (ops.has(op)) rows.push({ ...newFilterRow(field, op as CustomReportFilterOp), value: toText(v) });
      }
    } else {
      rows.push({ ...newFilterRow(field, 'eq'), value: toText(raw) });
    }
  }
  return rows;
}

/** Cell value -> display text (Decimal strings and ISO dates arrive as strings). */
export function formatCell(v: unknown): string {
  if (v === null || v === undefined || v === '') return '-';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) {
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}
