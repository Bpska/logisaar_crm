import Papa from 'papaparse';
import PDFDocument from 'pdfkit';

/**
 * Format-agnostic tabular view of a report, shared by scheduled reports (any /reports endpoint
 * result) and the custom report builder. Every cell is already a display string.
 */
export interface ReportTable {
  title: string;
  rows: Record<string, string>[];
}

export const REPORT_FORMATS = ['csv', 'pdf'] as const;
export type ReportFormatValue = (typeof REPORT_FORMATS)[number];

export interface RenderedReport {
  fileName: string;
  contentType: string;
  content: Buffer;
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Date) && !isDecimal(v);
const isDecimal = (v: unknown): v is { toFixed(n: number): string } =>
  typeof v === 'object' && v !== null && typeof (v as { toFixed?: unknown }).toFixed === 'function' && typeof (v as { d?: unknown }).d !== 'undefined';

/** Pure: one value as a CSV/PDF cell (Decimal → 2dp, Date → ISO, scalar arrays joined). */
export function toCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString();
  if (isDecimal(v)) return v.toFixed(2);
  if (Array.isArray(v)) return v.every((x) => !isPlainObject(x)) ? v.map(toCell).join('; ') : JSON.stringify(v);
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

/** Pure: `{ owner: { name: 'A' }, n: 1 }` → `{ 'owner.name': 'A', n: '1' }`. */
export function flattenRow(obj: Record<string, unknown>, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (isPlainObject(v)) Object.assign(out, flattenRow(v, key));
    else out[key] = toCell(v);
  }
  return out;
}

/**
 * Pure: turns a report result into tables. An array becomes one table; for an object, every
 * array-of-objects property becomes its own table and the remaining scalars / nested objects are
 * collected into a leading "Summary" table of metric/value pairs.
 */
export function reportToTables(title: string, data: unknown): ReportTable[] {
  if (Array.isArray(data)) return [{ title, rows: data.map((r) => (isPlainObject(r) ? flattenRow(r) : { value: toCell(r) })) }];
  if (!isPlainObject(data)) return [{ title, rows: [{ value: toCell(data) }] }];
  const summary: Record<string, string> = {};
  const tables: ReportTable[] = [];
  for (const [k, v] of Object.entries(data)) {
    if (Array.isArray(v) && v.every(isPlainObject)) tables.push({ title: k, rows: v.map((r) => flattenRow(r)) });
    else if (isPlainObject(v)) Object.assign(summary, flattenRow(v, k));
    else summary[k] = toCell(v);
  }
  const summaryRows = Object.entries(summary).map(([metric, value]) => ({ metric, value }));
  return summaryRows.length ? [{ title: `${title}: summary`, rows: summaryRows }, ...tables] : tables;
}

/** Union of row keys, in first-seen order. */
export function columnsOf(rows: Record<string, string>[]): string[] {
  const seen = new Set<string>();
  for (const r of rows) for (const k of Object.keys(r)) seen.add(k);
  return [...seen];
}

/** Pure: one table → plain CSV; several → sections separated by a `# title` line and a blank line. */
export function tablesToCsv(tables: ReportTable[]): string {
  const one = (t: ReportTable) => {
    const fields = columnsOf(t.rows);
    return Papa.unparse({ fields, data: t.rows.map((r) => fields.map((c) => r[c] ?? '')) });
  };
  if (tables.length === 1) return one(tables[0] as ReportTable);
  return tables.map((t) => `# ${t.title}\r\n${t.rows.length ? one(t) : '(no rows)'}`).join('\r\n\r\n');
}

const MAX_PDF_ROWS = 2000;

/** Simple text-table PDF (built-in Helvetica, same pdfkit setup as proposals.pdf.ts). */
export function tablesToPdf(title: string, tables: ReportTable[], subtitle?: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36, info: { Title: title, Author: 'Logisaar CRM', Subject: 'Report' } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const left = doc.page.margins.left;
    const width = doc.page.width - left - doc.page.margins.right;
    doc.font('Helvetica-Bold').fontSize(16).fillColor('#111111').text(title, { width });
    if (subtitle) doc.font('Helvetica').fontSize(9).fillColor('#555555').text(subtitle, { width });
    doc.moveDown(0.8);

    for (const table of tables) {
      doc.font('Helvetica-Bold').fontSize(11).fillColor('#111111').text(table.title, left, doc.y, { width });
      doc.moveDown(0.2);
      if (!table.rows.length) {
        doc.font('Helvetica').fontSize(8).fillColor('#555555').text('(no rows)', { width });
        doc.moveDown(0.8);
        continue;
      }
      const cols = columnsOf(table.rows);
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#333333').text(cols.join('  |  '), { width });
      doc.font('Helvetica').fontSize(8).fillColor('#222222');
      for (const row of table.rows.slice(0, MAX_PDF_ROWS)) doc.text(cols.map((c) => row[c] ?? '').join('  |  '), { width });
      if (table.rows.length > MAX_PDF_ROWS) doc.fillColor('#555555').text(`… ${table.rows.length - MAX_PDF_ROWS} more rows (use CSV for the full data)`, { width });
      doc.moveDown(0.8);
    }
    doc.end();
  });
}

/** Renders the tables in the requested format. */
export async function renderReport(title: string, baseName: string, tables: ReportTable[], format: ReportFormatValue, now: Date = new Date()): Promise<RenderedReport> {
  const stamp = now.toISOString().slice(0, 10);
  const safe = baseName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'report';
  if (format === 'pdf') {
    return { fileName: `${safe}-${stamp}.pdf`, contentType: 'application/pdf', content: await tablesToPdf(title, tables, `Generated ${now.toISOString()}`) };
  }
  return { fileName: `${safe}-${stamp}.csv`, contentType: 'text/csv; charset=utf-8', content: Buffer.from(tablesToCsv(tables), 'utf8') };
}

const escapeHtml = (s: string): string =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // EmailService renders `{{placeholders}}` in outgoing HTML; report data must never be treated as one.
    .replace(/\{\{/g, '&#123;&#123;');

/** Pure: compact HTML tables for an email body (first `maxRows` rows of each table). */
export function tablesToHtml(tables: ReportTable[], maxRows = 25): string {
  return tables
    .map((t) => {
      const cols = columnsOf(t.rows);
      const head = `<tr>${cols.map((c) => `<th align="left" style="border-bottom:1px solid #ddd;padding:4px 8px">${escapeHtml(c)}</th>`).join('')}</tr>`;
      const body = t.rows
        .slice(0, maxRows)
        .map((r) => `<tr>${cols.map((c) => `<td style="padding:2px 8px">${escapeHtml(r[c] ?? '')}</td>`).join('')}</tr>`)
        .join('');
      const more = t.rows.length > maxRows ? `<p style="color:#666">… and ${t.rows.length - maxRows} more rows</p>` : '';
      return `<h3>${escapeHtml(t.title)}</h3>${t.rows.length ? `<table style="border-collapse:collapse;font-size:12px">${head}${body}</table>${more}` : '<p>(no rows)</p>'}`;
    })
    .join('\n');
}
