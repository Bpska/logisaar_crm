import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsDate, IsEmail, IsIn, IsObject, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { EmptyToUndefined, ListQueryDto } from '../../../common/pagination/list-query.dto';
import { REPORT_FORMATS } from '../report-export';
import type { ReportFormatValue } from '../report-export';

export const REPORT_FREQUENCIES = ['daily', 'weekly', 'monthly'] as const;
export type ReportFrequencyValue = (typeof REPORT_FREQUENCIES)[number];

/**
 * Report types a schedule can run. Each maps to a ReportsService method (see SCHEDULABLE_REPORTS
 * in scheduled-reports.service.ts); `custom` runs a saved custom report (`filters.customReportId`).
 */
export const SCHEDULABLE_REPORT_TYPES = [
  'dashboard',
  'sales',
  'projects',
  'invoices_ageing',
  'sales_funnel',
  'lead_source_roi',
  'revenue_by_service',
  'utilization',
  'project_profitability',
  'client_ltv',
  'retention',
  'sla',
  'custom',
] as const;
export type SchedulableReportType = (typeof SCHEDULABLE_REPORT_TYPES)[number];

export const MAX_RECIPIENTS = 20;

export class CreateScheduledReportDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) name: string;
  @ApiProperty({ enum: SCHEDULABLE_REPORT_TYPES }) @IsIn(SCHEDULABLE_REPORT_TYPES) reportType: SchedulableReportType;
  @ApiPropertyOptional({
    type: Object,
    description: 'Report parameters. Built-in reports: { rangeDays?: 1-1095 } (window ending at run time; omitted = the report\'s default range). custom: { customReportId: uuid }.',
    example: { rangeDays: 30 },
  })
  @IsOptional()
  @IsObject()
  filters?: Record<string, unknown>;
  @ApiProperty({ type: [String], example: ['owner@logisaar.in'] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_RECIPIENTS)
  @IsEmail({}, { each: true })
  recipients: string[];
  @ApiProperty({ enum: REPORT_FREQUENCIES }) @IsIn(REPORT_FREQUENCIES) frequency: ReportFrequencyValue;
  @ApiPropertyOptional({ enum: REPORT_FORMATS, default: 'csv' }) @IsOptional() @IsIn(REPORT_FORMATS) format?: ReportFormatValue;
  @ApiPropertyOptional({ type: String, format: 'date-time', description: 'First run. Default: one period from now.' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  nextRunAt?: Date;
}

export class UpdateScheduledReportDto extends PartialType(CreateScheduledReportDto) {}

export class ListScheduledReportsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: SCHEDULABLE_REPORT_TYPES }) @IsOptional() @EmptyToUndefined() @IsIn(SCHEDULABLE_REPORT_TYPES) reportType?: SchedulableReportType;
}

export class ScheduledReportResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty({ enum: SCHEDULABLE_REPORT_TYPES }) reportType: string;
  @ApiProperty({ type: Object, nullable: true }) filters: Record<string, unknown> | null;
  @ApiProperty({ type: [String] }) recipients: string[];
  @ApiProperty({ enum: REPORT_FREQUENCIES }) frequency: ReportFrequencyValue;
  @ApiProperty({ enum: REPORT_FORMATS }) format: ReportFormatValue;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) lastRunAt: string | null;
  @ApiProperty({ format: 'date-time' }) nextRunAt: string;
  @ApiProperty({ nullable: true, type: String, format: 'uuid' }) createdById: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ format: 'date-time' }) updatedAt: string;
}

export class ScheduledReportRunResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() fileName: string;
  @ApiProperty() bytes: number;
  @ApiProperty({ description: 'Report emails sent (one per recipient; failed recipients are logged and not counted)' }) emailsQueued: number;
  @ApiProperty({ format: 'date-time' }) lastRunAt: string;
  @ApiProperty({ format: 'date-time' }) nextRunAt: string;
}
