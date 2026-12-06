import { ApiPropertyOptional } from '@nestjs/swagger';
import { LEAD_SOURCES, LEAD_STATUSES, SERVICE_TYPES } from '@logisaar/shared-types';
import type { LeadSource, LeadStatus, ServiceType } from '@logisaar/shared-types';
import { Type } from 'class-transformer';
import { IsBoolean, IsDate, IsIn, IsInt, IsOptional, IsUUID, Max, Min, ValidateIf } from 'class-validator';
import { EmptyToUndefined, ListQueryDto, ToArray, ToBoolean } from '../../../common/pagination/list-query.dto';

/**
 * GET /leads query. Multi-value filters accept `a,b` or repeated params.
 * `ownerId=unassigned` filters leads without an owner.
 */
export class ListLeadsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: LEAD_STATUSES, isArray: true })
  @IsOptional()
  @ToArray()
  @IsIn(LEAD_STATUSES, { each: true })
  status?: LeadStatus[];

  @ApiPropertyOptional({ enum: LEAD_SOURCES, isArray: true })
  @IsOptional()
  @ToArray()
  @IsIn(LEAD_SOURCES, { each: true })
  source?: LeadSource[];

  @ApiPropertyOptional({ description: 'User id, or `unassigned`' })
  @IsOptional()
  @EmptyToUndefined()
  @ValidateIf((_, v) => v !== 'unassigned')
  @IsUUID()
  ownerId?: string;

  @ApiPropertyOptional({ enum: SERVICE_TYPES, isArray: true, description: 'Matches leads interested in ANY of these' })
  @IsOptional()
  @ToArray()
  @IsIn(SERVICE_TYPES, { each: true })
  serviceInterest?: ServiceType[];

  @ApiPropertyOptional({ minimum: 0, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  scoreMin?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  scoreMax?: number;

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  createdFrom?: Date;

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  createdTo?: Date;

  @ApiPropertyOptional({ description: 'Only open leads whose next follow-up is in the past' })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  overdue?: boolean;
}

export class ListLeadActivitiesQueryDto extends ListQueryDto {}
