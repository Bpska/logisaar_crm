import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

export const MAX_PAGE_SIZE = 100;
export const DEFAULT_PAGE_SIZE = 20;

/** Trims strings and turns '' into undefined (query strings like `?status=`). */
export const EmptyToUndefined = () =>
  Transform(({ value }) => {
    if (typeof value !== 'string') return value;
    const v = value.trim();
    return v === '' ? undefined : v;
  });

/**
 * Accepts `?status=a,b`, `?status=a&status=b` or `?status[]=a` and yields string[].
 * Combine with `@IsIn(VALUES, { each: true })` / `@IsUUID('4', { each: true })`.
 */
export const ToArray = () =>
  Transform(({ value }) => {
    if (value === undefined || value === null || value === '') return undefined;
    const arr = (Array.isArray(value) ? value : [value]).flatMap((v) => String(v).split(','));
    const cleaned = arr.map((v) => v.trim()).filter(Boolean);
    return cleaned.length ? cleaned : undefined;
  });

export const ToBoolean = () =>
  Transform(({ value }) => {
    if (value === 'true' || value === '1' || value === true) return true;
    if (value === 'false' || value === '0' || value === false) return false;
    return value === '' ? undefined : value;
  });

/**
 * Base query DTO for every list endpoint. Extend it with resource filters:
 * `export class ListLeadsQueryDto extends ListQueryDto { ... }`.
 * The allowed `sort` fields are enforced per resource by `buildListArgs()`.
 */
export class ListQueryDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: MAX_PAGE_SIZE, default: DEFAULT_PAGE_SIZE })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  pageSize: number = DEFAULT_PAGE_SIZE;

  @ApiPropertyOptional({
    description: 'Comma-separated fields, `-` prefix for descending, e.g. `-createdAt,name`',
    example: '-createdAt',
  })
  @IsOptional()
  @EmptyToUndefined()
  @IsString()
  @Matches(/^-?[A-Za-z][A-Za-z0-9]*(,-?[A-Za-z][A-Za-z0-9]*)*$/, { message: 'sort must look like -createdAt,name' })
  sort?: string;

  @ApiPropertyOptional({ description: 'Free-text search' })
  @IsOptional()
  @EmptyToUndefined()
  @IsString()
  @MaxLength(200)
  q?: string;
}
