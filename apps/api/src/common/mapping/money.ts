import { applyDecorators } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Transform } from 'class-transformer';
import { Matches } from 'class-validator';

/** Money on the wire: a non-negative decimal string with up to 2 fraction digits. */
export const MONEY_PATTERN = /^\d{1,12}(\.\d{1,2})?$/;

/** DTO validator for money fields. Numbers are accepted and normalised to strings first. */
export const IsMoney = (): PropertyDecorator =>
  applyDecorators(
    Transform(({ value }) => (typeof value === 'number' && Number.isFinite(value) ? value.toFixed(2) : value)),
    Matches(MONEY_PATTERN, { message: 'must be a decimal amount with at most 2 fraction digits' }),
  );

/** DTO money string -> Prisma.Decimal (null clears, undefined leaves the column untouched). */
export function money(value: string | null | undefined): Prisma.Decimal | null | undefined {
  if (value === undefined) return undefined;
  return value === null ? null : new Prisma.Decimal(value);
}
