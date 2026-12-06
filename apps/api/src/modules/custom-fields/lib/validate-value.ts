import type { CustomFieldType } from '@prisma/client';

export interface FieldDefinition {
  key: string;
  label: string;
  fieldType: CustomFieldType;
  options: { value: string; label: string }[];
  isRequired: boolean;
}

export type ValidationResult = { ok: true; value: unknown } | { ok: false; error: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[0-9][0-9\s\-()]{5,19}$/;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const fail = (error: string): ValidationResult => ({ ok: false, error });
const ok = (value: unknown): ValidationResult => ({ ok: true, value });

function isEmpty(v: unknown): boolean {
  return v === null || v === undefined || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0);
}

/**
 * Validates and normalizes one custom-field value against its definition.
 * `null` / empty means "clear the value" and is only rejected for required fields.
 * Returns the value to persist (numbers as numbers, dates as ISO strings, selects as option values).
 */
export function validateCustomFieldValue(def: FieldDefinition, raw: unknown): ValidationResult {
  if (isEmpty(raw)) return def.isRequired ? fail(`${def.label} is required`) : ok(null);

  switch (def.fieldType) {
    case 'text':
      return typeof raw === 'string' && raw.length <= 500 ? ok(raw.trim()) : fail(`${def.label} must be text up to 500 characters`);
    case 'textarea':
      return typeof raw === 'string' && raw.length <= 10_000 ? ok(raw) : fail(`${def.label} must be text up to 10000 characters`);
    case 'number': {
      const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
      return Number.isFinite(n) ? ok(n) : fail(`${def.label} must be a number`);
    }
    case 'currency': {
      const n = typeof raw === 'number' ? raw : typeof raw === 'string' && /^\d{1,12}(\.\d{1,2})?$/.test(raw.trim()) ? Number(raw) : NaN;
      return Number.isFinite(n) && n >= 0 && n < 1e12 ? ok(Math.round(n * 100) / 100) : fail(`${def.label} must be a non-negative amount with up to 2 decimals`);
    }
    case 'date': {
      if (typeof raw !== 'string') return fail(`${def.label} must be an ISO date (YYYY-MM-DD)`);
      const t = Date.parse(raw);
      if (Number.isNaN(t)) return fail(`${def.label} must be a valid date`);
      if (DATE_ONLY.test(raw) && new Date(t).toISOString().slice(0, 10) !== raw) return fail(`${def.label} must be a valid date`);
      return ok(DATE_ONLY.test(raw) ? raw : new Date(t).toISOString());
    }
    case 'boolean':
      if (typeof raw === 'boolean') return ok(raw);
      if (raw === 'true' || raw === 'false') return ok(raw === 'true');
      return fail(`${def.label} must be true or false`);
    case 'select': {
      const allowed = def.options.map((o) => o.value);
      return typeof raw === 'string' && allowed.includes(raw) ? ok(raw) : fail(`${def.label} must be one of: ${allowed.join(', ')}`);
    }
    case 'multi_select': {
      const allowed = def.options.map((o) => o.value);
      if (!Array.isArray(raw) || !raw.every((v) => typeof v === 'string' && allowed.includes(v))) {
        return fail(`${def.label} must be a list of: ${allowed.join(', ')}`);
      }
      return ok([...new Set(raw as string[])]);
    }
    case 'url': {
      if (typeof raw !== 'string') return fail(`${def.label} must be a URL`);
      try {
        const u = new URL(raw.trim());
        return u.protocol === 'http:' || u.protocol === 'https:' ? ok(u.toString()) : fail(`${def.label} must be an http(s) URL`);
      } catch {
        return fail(`${def.label} must be a valid URL`);
      }
    }
    case 'email':
      return typeof raw === 'string' && raw.length <= 254 && EMAIL.test(raw.trim()) ? ok(raw.trim().toLowerCase()) : fail(`${def.label} must be a valid email address`);
    case 'phone':
      return typeof raw === 'string' && PHONE.test(raw.trim()) ? ok(raw.trim()) : fail(`${def.label} must be a valid phone number`);
    default:
      return fail(`${def.label} has an unsupported type`);
  }
}

/** Option lists are only valid (and required) for select-like fields. */
export function validateOptions(fieldType: CustomFieldType, options: { value: string; label: string }[] | undefined): string | null {
  const selectLike = fieldType === 'select' || fieldType === 'multi_select';
  if (!selectLike) return options && options.length > 0 ? 'options are only allowed for select and multi_select fields' : null;
  if (!options || options.length === 0) return 'options are required for select and multi_select fields';
  if (new Set(options.map((o) => o.value)).size !== options.length) return 'option values must be unique';
  return null;
}
