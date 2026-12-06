import { describe, expect, it } from 'vitest';
import { formatINR, humanize, toNumber } from './format';

describe('format', () => {
  it('formats decimal strings as INR with Indian grouping', () => {
    expect(formatINR('1234567.5').replace(/\s/g, '')).toBe('₹12,34,567.50');
    expect(formatINR(null)).toContain('0.00');
  });
  it('coerces numbers safely', () => {
    expect(toNumber('abc')).toBe(0);
    expect(toNumber('12.5')).toBe(12.5);
  });
  it('humanizes enum values', () => {
    expect(humanize('proposal_sent')).toBe('Proposal sent');
  });
});
