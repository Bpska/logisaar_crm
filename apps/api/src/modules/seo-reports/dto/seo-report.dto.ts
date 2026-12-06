import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import type { UserRef } from '@logisaar/shared-types';
import { Type } from 'class-transformer';
import { IsDate, IsObject, IsOptional, IsString, IsUUID, Matches } from 'class-validator';
import { EmptyToUndefined, ListQueryDto } from '../../../common/pagination/list-query.dto';

/** `YYYY-MM`: the calendar month the report covers. */
const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;

export class CreateSeoReportDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() clientId: string;
  @ApiProperty({ example: '2026-10', description: 'Calendar month the report covers (YYYY-MM)' })
  @Matches(PERIOD, { message: 'period must be in YYYY-MM form' })
  period: string;
  @ApiPropertyOptional({
    type: Object,
    description: '{ rankings?: [{ keyword, position, change }], traffic?: { sessions, users, change }, leadsGenerated?: number, workSummary?: string }',
    example: { rankings: [{ keyword: 'ai agents bhubaneswar', position: 4, change: 2 }], traffic: { sessions: 2140, users: 1680, change: 12 }, leadsGenerated: 9, workSummary: 'Published 4 blog posts, fixed 11 technical SEO issues.' },
  })
  @IsOptional()
  @IsObject()
  metrics?: Record<string, unknown>;
  @ApiPropertyOptional({ description: 'URL of an uploaded report PDF (upload via the files API first)' }) @IsOptional() @EmptyToUndefined() @IsString() reportUrl?: string;
  @ApiPropertyOptional({ format: 'uuid', description: 'Files module id of the uploaded report PDF' }) @IsOptional() @IsUUID() fileId?: string;
  @ApiPropertyOptional({ description: 'Set to publish immediately (visible on the client portal); omit to save as a draft' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  publishedAt?: Date;
}

export class UpdateSeoReportDto extends PartialType(CreateSeoReportDto) {}

export class ListSeoReportsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() clientId?: string;
}

export class SeoReportResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) clientId: string;
  @ApiProperty({ type: Object }) client: { id: string; name: string } | null;
  @ApiProperty() period: string;
  @ApiProperty({ type: Object }) metrics: Record<string, unknown>;
  @ApiProperty({ nullable: true, type: String }) reportUrl: string | null;
  @ApiProperty({ nullable: true, type: String }) fileId: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) publishedAt: string | null;
  @ApiProperty({ nullable: true, type: Object }) createdBy: UserRef | null;
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}
