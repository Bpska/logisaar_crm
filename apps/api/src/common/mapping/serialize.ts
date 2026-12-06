import type { Prisma } from '@prisma/client';
import type { UserRef } from '@logisaar/shared-types';

/** Mapper helpers — every `*.mapper.ts` uses these so wire formats stay uniform. */

/** Decimal -> fixed 2-dp string (money), null-safe. */
export function decimalToString(value: Prisma.Decimal | null | undefined): string | null {
  return value == null ? null : value.toFixed(2);
}

export function isoOrNull(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

export function jsonObject(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

export function splitName(name: string): { firstName: string; lastName: string } {
  const trimmed = name.trim();
  const idx = trimmed.indexOf(' ');
  return idx === -1
    ? { firstName: trimmed, lastName: '' }
    : { firstName: trimmed.slice(0, idx), lastName: trimmed.slice(idx + 1).trim() };
}

/** Prisma `select` for embedding a user reference. Pair with `toUserRef`. */
export const USER_REF_SELECT = {
  id: true,
  name: true,
  email: true,
  avatarUrl: true,
} as const satisfies Prisma.UserSelect;

export type UserRefRow = Prisma.UserGetPayload<{ select: typeof USER_REF_SELECT }>;

export function toUserRef(user: UserRefRow | null | undefined): UserRef | null {
  if (!user) return null;
  return { id: user.id, name: user.name, ...splitName(user.name), email: user.email, avatarUrl: user.avatarUrl };
}
