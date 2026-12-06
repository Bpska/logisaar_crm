import { normalizeEmail, normalizePhone } from './normalize';

export interface DedupeCandidate {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  companyName: string | null;
}

export interface DuplicateMatch {
  leadId: string;
  reason: 'email' | 'phone' | 'name_company';
  similarity: number;
}

/** Levenshtein-based similarity in [0, 1] on normalised strings (case/punctuation/space-insensitive). */
export function similarity(a: string | null | undefined, b: string | null | undefined): number {
  const x = (a ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const y = (b ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!x || !y) return 0;
  if (x === y) return 1;
  const prev = Array.from({ length: y.length + 1 }, (_, i) => i);
  for (let i = 1; i <= x.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= y.length; j++) {
      const tmp = prev[j]!;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diag + (x[i - 1] === y[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return 1 - prev[y.length]! / Math.max(x.length, y.length);
}

export const NAME_COMPANY_THRESHOLD = 0.85;

/**
 * In-memory duplicate index over existing leads (and rows already accepted from the same file).
 * Match order: exact email -> phone (last 10 digits) -> fuzzy name AND company (both >= 0.85).
 */
export class DedupeIndex {
  private readonly byEmail = new Map<string, string>();
  private readonly byPhone = new Map<string, string>();
  private readonly people: DedupeCandidate[] = [];

  constructor(candidates: DedupeCandidate[] = []) {
    for (const c of candidates) this.add(c);
  }

  add(c: DedupeCandidate): void {
    const e = normalizeEmail(c.email);
    const p = normalizePhone(c.phone);
    if (e && !this.byEmail.has(e)) this.byEmail.set(e, c.id);
    if (p && !this.byPhone.has(p)) this.byPhone.set(p, c.id);
    if (c.name && c.companyName) this.people.push(c);
  }

  find(row: { name?: string | null; email?: string | null; phone?: string | null; companyName?: string | null }): DuplicateMatch | null {
    const e = normalizeEmail(row.email);
    if (e) {
      const id = this.byEmail.get(e);
      if (id) return { leadId: id, reason: 'email', similarity: 1 };
    }
    const p = normalizePhone(row.phone);
    if (p) {
      const id = this.byPhone.get(p);
      if (id) return { leadId: id, reason: 'phone', similarity: 1 };
    }
    if (row.name && row.companyName) {
      let best: DuplicateMatch | null = null;
      for (const c of this.people) {
        const n = similarity(row.name, c.name);
        if (n < NAME_COMPANY_THRESHOLD) continue;
        const co = similarity(row.companyName, c.companyName);
        if (co < NAME_COMPANY_THRESHOLD) continue;
        const score = Math.round(((n + co) / 2) * 100) / 100;
        if (!best || score > best.similarity) best = { leadId: c.id, reason: 'name_company', similarity: score };
      }
      return best;
    }
    return null;
  }
}
