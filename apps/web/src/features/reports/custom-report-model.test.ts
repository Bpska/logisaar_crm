import { describe, expect, it } from 'vitest';
import { allowedOps, buildFilters, parseFilters, type FilterRow } from './custom-report-model';
import type { CustomReportEntityField } from './types';

const fields: CustomReportEntityField[] = [
  { name: 'name', kind: 'string', groupable: true },
  { name: 'score', kind: 'number', groupable: false },
  { name: 'estimatedValue', kind: 'decimal', groupable: false },
  { name: 'createdAt', kind: 'date', groupable: false },
  { name: 'portalEnabled', kind: 'boolean', groupable: true },
  { name: 'status', kind: 'enum', values: ['new', 'won'], groupable: true },
];

const row = (field: string, op: FilterRow['op'], value: string): FilterRow => ({ id: field + op, field, op, value });

describe('custom report filter model', () => {
  it('mirrors the backend operator allow-list per field kind', () => {
    expect(allowedOps('string')).toEqual(['eq', 'in', 'contains']);
    expect(allowedOps('enum')).toEqual(['eq', 'in']);
    expect(allowedOps('uuid')).toEqual(['eq', 'in']);
    expect(allowedOps('boolean')).toEqual(['eq']);
    expect(allowedOps('date')).toEqual(['eq', 'in', 'gte', 'lte']);
    expect(allowedOps('decimal')).toEqual(['eq', 'in', 'gte', 'lte']);
  });

  it('builds typed filter objects, merging rows on the same field and skipping blanks', () => {
    expect(
      buildFilters(
        [
          row('createdAt', 'gte', '2026-01-01'),
          row('createdAt', 'lte', '2026-03-31'),
          row('score', 'gte', '50'),
          row('status', 'in', 'new, won'),
          row('portalEnabled', 'eq', 'false'),
          row('name', 'contains', ''),
          row('', 'eq', 'x'),
        ],
        fields,
      ),
    ).toEqual({
      createdAt: { gte: '2026-01-01', lte: '2026-03-31' },
      score: { gte: 50 },
      status: { in: ['new', 'won'] },
      portalEnabled: { eq: false },
    });
    expect(buildFilters([row('name', 'eq', '  ')], fields)).toBeUndefined();
  });

  it('parses saved filters back into rows', () => {
    const rows = parseFilters({ status: 'new', createdAt: { gte: '2026-01-01T00:00:00.000Z' }, score: { in: [1, 2] } });
    expect(rows.map(({ field, op, value }) => ({ field, op, value }))).toEqual([
      { field: 'status', op: 'eq', value: 'new' },
      { field: 'createdAt', op: 'gte', value: '2026-01-01' },
      { field: 'score', op: 'in', value: '1, 2' },
    ]);
  });
});
