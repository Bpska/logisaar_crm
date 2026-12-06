import { describe, expect, it } from 'vitest';
import { riskBadgeLabel, riskBadgeVariant } from './risk-badge';

describe('riskBadgeVariant', () => {
  it('maps each risk level to a badge variant', () => {
    expect(riskBadgeVariant('high')).toBe('destructive');
    expect(riskBadgeVariant('medium')).toBe('warning');
    expect(riskBadgeVariant('low')).toBe('secondary');
    expect(riskBadgeVariant('none')).toBe('success');
  });
  it('treats missing risk as "none" (success)', () => {
    expect(riskBadgeVariant(null)).toBe('success');
    expect(riskBadgeVariant(undefined)).toBe('success');
  });
});

describe('riskBadgeLabel', () => {
  it('reads "On track" for none / missing', () => {
    expect(riskBadgeLabel('none')).toBe('On track');
    expect(riskBadgeLabel(null)).toBe('On track');
    expect(riskBadgeLabel(undefined)).toBe('On track');
  });
  it('capitalizes the level and appends "risk" otherwise', () => {
    expect(riskBadgeLabel('low')).toBe('Low risk');
    expect(riskBadgeLabel('medium')).toBe('Medium risk');
    expect(riskBadgeLabel('high')).toBe('High risk');
  });
});
