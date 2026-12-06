import { ApiPropertyOptional } from '@nestjs/swagger';
import { INVOICE_STATUSES } from '@logisaar/shared-types';
import type { InvoiceStatus } from '@logisaar/shared-types';
import { Type } from 'class-transformer';
import { IsBoolean, IsDate, IsIn, IsOptional, IsUUID } from 'class-validator';
import { EmptyToUndefined, ListQueryDto, ToArray, ToBoolean } from '../../../common/pagination/list-query.dto';

export class ListInvoicesQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: INVOICE_STATUSES, isArray: true }) @IsOptional() @ToArray() @IsIn(INVOICE_STATUSES, { each: true }) status?: InvoiceStatus[];
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() clientId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() projectId?: string;
  @ApiPropertyOptional({ description: 'Past due date with a balance still to collect (draft/void/paid never match)' })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  overdue?: boolean;
  @ApiPropertyOptional({ type: String, format: 'date-time' }) @IsOptional() @EmptyToUndefined() @Type(() => Date) @IsDate() issueFrom?: Date;
  @ApiPropertyOptional({ type: String, format: 'date-time' }) @IsOptional() @EmptyToUndefined() @Type(() => Date) @IsDate() issueTo?: Date;
  @ApiPropertyOptional({ type: String, format: 'date-time' }) @IsOptional() @EmptyToUndefined() @Type(() => Date) @IsDate() dueFrom?: Date;
  @ApiPropertyOptional({ type: String, format: 'date-time' }) @IsOptional() @EmptyToUndefined() @Type(() => Date) @IsDate() dueTo?: Date;
}

export class ListPaymentsQueryDto extends ListQueryDto {}
