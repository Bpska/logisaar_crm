import type { FieldDefinition } from './validate-value';
import { validateCustomFieldValue, validateOptions } from './validate-value';

const def = (fieldType: FieldDefinition['fieldType'], extra: Partial<FieldDefinition> = {}): FieldDefinition => ({ key: 'k', label: 'Field', fieldType, options: [], isRequired: false, ...extra });
const ok = (d: FieldDefinition, v: unknown) => {
  const r = validateCustomFieldValue(d, v);
  return r.ok ? r.value : `ERR:${r.error}`;
};

describe('validateCustomFieldValue', () => {
  it('treats empty as a clear unless required', () => {
    expect(ok(def('text'), null)).toBeNull();
    expect(ok(def('text'), '  ')).toBeNull();
    expect(ok(def('text', { isRequired: true }), null)).toMatch(/required/);
  });
  it('validates text, number and currency', () => {
    expect(ok(def('text'), ' hi ')).toBe('hi');
    expect(ok(def('text'), 5)).toMatch(/ERR/);
    expect(ok(def('number'), '12.5')).toBe(12.5);
    expect(ok(def('number'), 'abc')).toMatch(/ERR/);
    expect(ok(def('currency'), '1500.50')).toBe(1500.5);
    expect(ok(def('currency'), -1)).toMatch(/ERR/);
    expect(ok(def('currency'), '1.234')).toMatch(/ERR/);
  });
  it('validates dates and booleans', () => {
    expect(ok(def('date'), '2026-11-03')).toBe('2026-11-03');
    expect(ok(def('date'), '2026-02-30')).toMatch(/ERR/);
    expect(ok(def('date'), 'soon')).toMatch(/ERR/);
    expect(ok(def('boolean'), true)).toBe(true);
    expect(ok(def('boolean'), 'false')).toBe(false);
    expect(ok(def('boolean'), 'yes')).toMatch(/ERR/);
  });
  it('validates select and multi_select against the options', () => {
    const options = [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }];
    expect(ok(def('select', { options }), 'a')).toBe('a');
    expect(ok(def('select', { options }), 'z')).toMatch(/ERR/);
    expect(ok(def('multi_select', { options }), ['a', 'b', 'a'])).toEqual(['a', 'b']);
    expect(ok(def('multi_select', { options }), ['a', 'z'])).toMatch(/ERR/);
    expect(ok(def('multi_select', { options }), 'a')).toMatch(/ERR/);
  });
  it('validates url, email and phone', () => {
    expect(ok(def('url'), 'https://logisaar.in/x')).toBe('https://logisaar.in/x');
    expect(ok(def('url'), 'ftp://x.com')).toMatch(/ERR/);
    expect(ok(def('url'), 'not a url')).toMatch(/ERR/);
    expect(ok(def('email'), 'Hi@Logisaar.IN')).toBe('hi@logisaar.in');
    expect(ok(def('email'), 'nope')).toMatch(/ERR/);
    expect(ok(def('phone'), '+91 94370 00001')).toBe('+91 94370 00001');
    expect(ok(def('phone'), 'call me')).toMatch(/ERR/);
  });
});

describe('validateOptions', () => {
  it('requires unique options for select fields and forbids them elsewhere', () => {
    expect(validateOptions('select', undefined)).toMatch(/required/);
    expect(validateOptions('select', [{ value: 'a', label: 'A' }, { value: 'a', label: 'B' }])).toMatch(/unique/);
    expect(validateOptions('multi_select', [{ value: 'a', label: 'A' }])).toBeNull();
    expect(validateOptions('text', [{ value: 'a', label: 'A' }])).toMatch(/only allowed/);
    expect(validateOptions('text', undefined)).toBeNull();
  });
});
