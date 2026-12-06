import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsObject, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { ListQueryDto } from '../../../common/pagination/list-query.dto';
import { REPORT_FORMATS } from '../report-export';
import type { ReportFormatValue } from '../report-export';

export const CUSTOM_REPORT_ENTITY_NAMES = ['leads', 'clients', 'projects', 'invoices', 'tasks'] as const;
export type CustomReportEntity = (typeof CUSTOM_REPORT_ENTITY_NAMES)[number];
export const MAX_CUSTOM_REPORT_FIELDS = 40;
/** Row cap for one run / export (`truncated` is set when more rows matched). */
export const MAX_CUSTOM_REPORT_ROWS = 5000;

export class RunCustomReportDto {
  @ApiProperty({ enum: CUSTOM_REPORT_ENTITY_NAMES }) @IsIn(CUSTOM_REPORT_ENTITY_NAMES) entity: CustomReportEntity;
  @ApiProperty({ type: [String], description: 'Allow-listed columns of `entity` (see GET /reports/custom/entities)', example: ['name', 'status', 'source'] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_CUSTOM_REPORT_FIELDS)
  @IsString({ each: true })
  fields: string[];
  @ApiPropertyOptional({
    type: Object,
    description: 'Per-field filter: a value (equality) or { eq, in, gte, lte, contains }. Only allow-listed fields.',
    example: { status: { in: ['new', 'contacted'] }, createdAt: { gte: '2026-01-01' } },
  })
  @IsOptional()
  @IsObject()
  filters?: Record<string, unknown>;
  @ApiPropertyOptional({ description: 'Allow-listed text/enum/id/boolean column to group by (returns count + sums of numeric fields)' })
  @IsOptional()
  @IsString()
  groupBy?: string;
  @ApiPropertyOptional({ description: 'When given, the definition is also saved as a custom report (needs reports:write)' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string;
}

/** POST /reports/custom: save a named definition. */
export class SaveCustomReportDto extends OmitType(RunCustomReportDto, ['name'] as const) {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) name: string;
}

export class UpdateCustomReportDto extends PartialType(SaveCustomReportDto) {}

export class ExportCustomReportDto {
  @ApiPropertyOptional({ enum: REPORT_FORMATS, default: 'csv' }) @IsOptional() @IsIn(REPORT_FORMATS) format?: ReportFormatValue;
}

export class ListCustomReportsQueryDto extends ListQueryDto {}

export class CustomReportResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty({ enum: CUSTOM_REPORT_ENTITY_NAMES }) entity: string;
  @ApiProperty({ type: [String] }) fields: string[];
  @ApiProperty({ type: Object, nullable: true }) filters: Record<string, unknown> | null;
  @ApiProperty({ nullable: true, type: String }) groupBy: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'uuid' }) createdById: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ format: 'date-time' }) updatedAt: string;
}

export class CustomReportResultDto {
  @ApiProperty({ enum: CUSTOM_REPORT_ENTITY_NAMES }) entity: string;
  @ApiProperty({ type: [String] }) fields: string[];
  @ApiProperty({ nullable: true, type: String }) groupBy: string | null;
  @ApiProperty({
    type: [String],
    description: 'Row keys in display order: `fields`, or with groupBy: [groupBy, "count", "<numericField>_sum", ...]',
  })
  columns: string[];
  @ApiProperty({ type: [Object], description: 'Rows (Decimal as 2dp strings, dates as ISO strings)' }) rows: Record<string, unknown>[];
  @ApiProperty() rowCount: number;
  @ApiProperty({ description: 'True when the row limit cut the result short' }) truncated: boolean;
  @ApiPropertyOptional({ type: CustomReportResponseDto, description: 'Present when `name` was given and the definition was saved' })
  saved?: CustomReportResponseDto;
}

export class CustomReportEntityFieldDto {
  @ApiProperty() name: string;
  @ApiProperty({ enum: ['string', 'uuid', 'number', 'decimal', 'date', 'boolean', 'enum'] }) kind: string;
  @ApiPropertyOptional({ type: [String] }) values?: string[];
  @ApiProperty() groupable: boolean;
}

export class CustomReportEntityDto {
  @ApiProperty({ enum: CUSTOM_REPORT_ENTITY_NAMES }) entity: string;
  @ApiProperty() permission: string;
  @ApiProperty({ type: [CustomReportEntityFieldDto] }) fields: CustomReportEntityFieldDto[];
}
