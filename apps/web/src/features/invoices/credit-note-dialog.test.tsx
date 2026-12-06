import { describe, expect, it } from 'vitest';
import { makeCreditNoteSchema } from './credit-note-dialog';

describe('makeCreditNoteSchema', () => {
  const schema = makeCreditNoteSchema(1000);

  it('accepts a positive amount within the balance due, with a reason', () => {
    const r = schema.safeParse({ amount: 500, reason: 'Goodwill adjustment' });
    expect(r.success).toBe(true);
  });

  it('rejects an amount of zero or negative', () => {
    expect(schema.safeParse({ amount: 0, reason: 'x' }).success).toBe(false);
    expect(schema.safeParse({ amount: -10, reason: 'x' }).success).toBe(false);
  });

  it('rejects an amount exceeding the balance due', () => {
    const r = schema.safeParse({ amount: 1000.01, reason: 'Too much' });
    expect(r.success).toBe(false);
  });

  it('accepts an amount exactly equal to the balance due', () => {
    expect(schema.safeParse({ amount: 1000, reason: 'Full write-off' }).success).toBe(true);
  });

  it('requires a non-empty reason', () => {
    expect(schema.safeParse({ amount: 10, reason: '' }).success).toBe(false);
    expect(schema.safeParse({ amount: 10, reason: '   ' }).success).toBe(false);
  });
});
