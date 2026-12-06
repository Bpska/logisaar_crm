/**
 * Handlebars-style variable rendering used by email/WhatsApp templates and
 * automation actions.
 *
 *  - `{{client.name}}`            dotted path lookup (HTML-escaped when `html: true`)
 *  - `{{{portal.url}}}`           triple braces: never escaped
 *  - `{{lead.whatsappNumber || lead.phone || "n/a"}}`   fallback chain (identifiers or quoted literals)
 *  - `{{1}}`                      positional keys (WhatsApp templates)
 *
 * Missing values render as an empty string. Block helpers are not supported.
 */
export type TemplateVars = Record<string, unknown>;

const TAG = /\{\{\{\s*([^{}]+?)\s*\}\}\}|\{\{\s*([^{}]+?)\s*\}\}/g;

export function lookupPath(vars: unknown, path: string): unknown {
  let cur: unknown = vars;
  for (const key of path.split('.')) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur;
}

function literal(token: string): string | null {
  const m = /^(["'])(.*)\1$/s.exec(token);
  return m ? (m[2] ?? '') : null;
}

function isBlank(v: unknown): boolean {
  return v === undefined || v === null || v === '';
}

function evaluate(expression: string, vars: TemplateVars): unknown {
  for (const raw of expression.split('||')) {
    const token = raw.trim();
    if (!token) continue;
    const lit = literal(token);
    const value = lit !== null ? lit : lookupPath(vars, token);
    if (!isBlank(value)) return value;
  }
  return '';
}

export function stringifyValue(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export function escapeHtml(input: string): string {
  return input.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}

export function renderTemplate(template: string, vars: TemplateVars, options: { html?: boolean } = {}): string {
  return template.replace(TAG, (_m, raw: string | undefined, escaped: string | undefined) => {
    const expr = raw ?? escaped ?? '';
    const text = stringifyValue(evaluate(expr, vars));
    return raw !== undefined || !options.html ? text : escapeHtml(text);
  });
}

/** Distinct variable paths used by a template, in order of first use (literals excluded). */
export function extractVariables(...templates: (string | null | undefined)[]): string[] {
  const out = new Set<string>();
  for (const t of templates) {
    if (!t) continue;
    for (const m of t.matchAll(TAG)) {
      for (const part of (m[1] ?? m[2] ?? '').split('||')) {
        const token = part.trim();
        if (token && literal(token) === null) out.add(token);
      }
    }
  }
  return [...out];
}

/** Renders every string inside a JSON-like structure (automation action params). */
export function renderDeep<T>(value: T, vars: TemplateVars): T {
  if (typeof value === 'string') return renderTemplate(value, vars) as T;
  if (Array.isArray(value)) return value.map((v) => renderDeep(v, vars)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, renderDeep(v, vars)])) as T;
  }
  return value;
}
