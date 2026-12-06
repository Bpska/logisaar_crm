import { format, formatDistanceToNowStrict, isValid, parseISO } from 'date-fns';

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const inrCompact = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  notation: 'compact',
  maximumFractionDigits: 1,
});

export function toNumber(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

/** Format a decimal string / number as INR (en-IN). */
export function formatINR(value: string | number | null | undefined): string {
  return inr.format(toNumber(value));
}

export function formatINRCompact(value: string | number | null | undefined): string {
  return inrCompact.format(toNumber(value));
}

function toDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const d = typeof value === 'string' ? parseISO(value) : value;
  return isValid(d) ? d : null;
}

export function formatDate(value: string | Date | null | undefined, pattern = 'dd MMM yyyy'): string {
  const d = toDate(value);
  return d ? format(d, pattern) : '-';
}

export function formatDateTime(value: string | Date | null | undefined): string {
  return formatDate(value, 'dd MMM yyyy, h:mm a');
}

export function timeAgo(value: string | Date | null | undefined): string {
  const d = toDate(value);
  return d ? `${formatDistanceToNowStrict(d)} ago` : '-';
}

export function isOverdue(value: string | null | undefined): boolean {
  const d = toDate(value);
  return !!d && d.getTime() < Date.now();
}

/** `lead_status` -> `Lead status`. */
export function humanize(value: string | null | undefined): string {
  if (!value) return '';
  const s = value.replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function fullName(u?: { firstName: string; lastName?: string | null } | null): string {
  return u ? `${u.firstName} ${u.lastName ?? ''}`.trim() : 'Unassigned';
}

export function initials(u?: { firstName: string; lastName?: string | null } | null): string {
  if (!u) return '?';
  return `${u.firstName.charAt(0)}${(u.lastName ?? '').charAt(0)}`.toUpperCase();
}

export function formatBytes(bytes?: number | null): string {
  if (!bytes) return '-';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(n >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}
