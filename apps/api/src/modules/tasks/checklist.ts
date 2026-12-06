import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/** One checklist line, stored in `tasks.checklist` / `template_tasks.checklist` as JSON. */
export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export class ChecklistItemDto {
  @ApiPropertyOptional({ description: 'Generated when omitted' }) @IsOptional() @IsString() @MaxLength(64) id?: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(500) text: string;
  @ApiPropertyOptional({ default: false }) @IsOptional() @IsBoolean() done?: boolean;
}

/** Pure: fills in ids / done flags and guarantees unique ids. */
export function normalizeChecklist(input: readonly ChecklistItemDto[] | undefined): ChecklistItem[] {
  const seen = new Set<string>();
  return (input ?? []).map((item) => {
    let id = item.id?.trim() || randomUUID();
    if (seen.has(id)) id = randomUUID();
    seen.add(id);
    return { id, text: item.text.trim(), done: item.done ?? false };
  });
}

/** Pure: reads the JSON column defensively (bad shapes yield an empty list). */
export function parseChecklist(value: Prisma.JsonValue | null | undefined): ChecklistItem[] {
  if (!Array.isArray(value)) return [];
  const out: ChecklistItem[] = [];
  for (const raw of value) {
    if (raw && typeof raw === 'object' && !Array.isArray(raw) && typeof raw.text === 'string') {
      out.push({ id: typeof raw.id === 'string' ? raw.id : randomUUID(), text: raw.text, done: raw.done === true });
    }
  }
  return out;
}
