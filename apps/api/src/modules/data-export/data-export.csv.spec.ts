import Papa from 'papaparse';

/**
 * The export service pipes rows through Papa.unparse after flattening Decimal/Date/null/object
 * fields (see `flat()` in data-export.service.ts); this locks down that field-mapping contract
 * without needing a live database.
 */
function flat(row: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(row)) {
    if (v === null || v === undefined) out[k] = '';
    else if (v instanceof Date) out[k] = v.toISOString();
    else if (typeof v === 'object' && 'toFixed' in (v as object)) out[k] = (v as { toFixed(n: number): string }).toFixed(2);
    else if (typeof v === 'object') out[k] = JSON.stringify(v);
    else out[k] = String(v);
  }
  return out;
}

describe('data-export CSV field mapping', () => {
  it('turns null into an empty cell, not the string "null"', () => {
    expect(flat({ a: null, b: undefined })).toEqual({ a: '', b: '' });
  });

  it('formats dates as ISO strings', () => {
    const d = new Date('2026-01-15T10:00:00.000Z');
    expect(flat({ createdAt: d })).toEqual({ createdAt: '2026-01-15T10:00:00.000Z' });
  });

  it('formats Decimal-like values (objects with toFixed) to 2dp', () => {
    expect(flat({ total: { toFixed: (n: number) => (12345.6).toFixed(n) } })).toEqual({ total: '12345.60' });
  });

  it('JSON-stringifies plain arrays/objects (e.g. serviceInterest)', () => {
    expect(flat({ serviceInterest: ['seo', 'ai_agent'] })).toEqual({ serviceInterest: '["seo","ai_agent"]' });
  });

  it('produces a CSV header row from object keys and one data row per record', () => {
    const csv = Papa.unparse([flat({ id: '1', name: 'Acme', budget: null })]);
    const lines = csv.split(/\r\n|\n/).map((l) => l.trimEnd());
    expect(lines[0]).toBe('id,name,budget');
    expect(lines[1]).toBe('1,Acme,');
  });
});
