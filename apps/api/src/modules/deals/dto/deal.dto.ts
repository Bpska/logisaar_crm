import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { SERVICE_TYPES } from '@logisaar/shared-types';
import type { ServiceType, UserRef } from '@logisaar/shared-types';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDate,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { IsMoney } from '../../../common/mapping/money';
import { EmptyToUndefined, ListQueryDto, ToArray } from '../../../common/pagination/list-query.dto';

export const DEAL_STATUSES = ['open', 'won', 'lost'] as const;
export type DealStatusValue = (typeof DEAL_STATUSES)[number];

// ----- Deals -----------------------------------------------------------------

export class CreateDealDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) title: string;
  @ApiPropertyOptional({ format: 'uuid', description: 'Defaults to the org default pipeline' }) @IsOptional() @IsUUID() pipelineId?: string;
  @ApiPropertyOptional({ format: 'uuid', description: 'Defaults to the first open stage of the pipeline' }) @IsOptional() @IsUUID() stageId?: string;
  @ApiPropertyOptional({ description: 'INR decimal string' }) @IsOptional() @IsMoney() valueInr?: string;
  @ApiPropertyOptional({ minimum: 0, maximum: 100, description: 'Defaults to the stage probability' }) @IsOptional() @IsInt() @Min(0) @Max(100) probability?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Date) @IsDate() expectedClose?: Date | null;
  @ApiPropertyOptional({ enum: SERVICE_TYPES }) @IsOptional() @IsIn(SERVICE_TYPES) serviceType?: ServiceType | null;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() ownerId?: string | null;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() leadId?: string | null;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() clientId?: string | null;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() companyId?: string | null;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() contactId?: string | null;
}

export class UpdateDealDto extends PartialType(OmitType(CreateDealDto, ['pipelineId'] as const)) {
  @ApiPropertyOptional({ description: 'Kanban order inside the stage column' }) @IsOptional() @IsNumber() position?: number;
  @ApiPropertyOptional({ maxLength: 500 }) @IsOptional() @IsString() @MaxLength(500) lostReason?: string | null;
}

export class MoveDealDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() stageId: string;
  @ApiPropertyOptional({ description: 'Float position in the target column; appended when omitted' }) @IsOptional() @IsNumber() position?: number;
  @ApiPropertyOptional({ maxLength: 500 }) @IsOptional() @IsString() @MaxLength(500) lostReason?: string;
}

export class ListDealsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() pipelineId?: string;
  @ApiPropertyOptional({ format: 'uuid', isArray: true }) @IsOptional() @ToArray() @IsUUID('all', { each: true }) stageId?: string[];
  @ApiPropertyOptional({ enum: DEAL_STATUSES, isArray: true }) @IsOptional() @ToArray() @IsIn(DEAL_STATUSES, { each: true }) status?: DealStatusValue[];
  @ApiPropertyOptional({ description: 'User id, or `unassigned`' }) @IsOptional() @EmptyToUndefined() @ValidateIf((_, v) => v !== 'unassigned') @IsUUID() ownerId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() clientId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() leadId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() companyId?: string;
  @ApiPropertyOptional({ enum: SERVICE_TYPES, isArray: true }) @IsOptional() @ToArray() @IsIn(SERVICE_TYPES, { each: true }) serviceType?: ServiceType[];
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) valueMin?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) valueMax?: number;
  @ApiPropertyOptional({ type: String, format: 'date-time' }) @IsOptional() @Type(() => Date) @IsDate() expectedFrom?: Date;
  @ApiPropertyOptional({ type: String, format: 'date-time' }) @IsOptional() @Type(() => Date) @IsDate() expectedTo?: Date;
}

export class DealStageRefDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty() position: number;
  @ApiProperty() probability: number;
  @ApiProperty() isWon: boolean;
  @ApiProperty() isLost: boolean;
  @ApiProperty({ nullable: true, type: String }) color: string | null;
}

export class DealResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) organizationId: string;
  @ApiProperty() title: string;
  @ApiProperty({ format: 'uuid' }) pipelineId: string;
  @ApiProperty({ format: 'uuid' }) stageId: string;
  @ApiProperty({ type: DealStageRefDto }) stage: DealStageRefDto;
  @ApiProperty({ nullable: true, type: String }) ownerId: string | null;
  @ApiProperty({ nullable: true, type: Object }) owner: UserRef | null;
  @ApiProperty({ nullable: true, type: String }) leadId: string | null;
  @ApiProperty({ nullable: true, type: Object }) lead: { id: string; name: string } | null;
  @ApiProperty({ nullable: true, type: String }) clientId: string | null;
  @ApiProperty({ nullable: true, type: Object }) client: { id: string; name: string } | null;
  @ApiProperty({ nullable: true, type: String }) companyId: string | null;
  @ApiProperty({ nullable: true, type: Object }) company: { id: string; name: string } | null;
  @ApiProperty({ nullable: true, type: String }) contactId: string | null;
  @ApiProperty({ nullable: true, type: Object }) contact: { id: string; name: string } | null;
  @ApiProperty({ nullable: true, enum: SERVICE_TYPES }) serviceType: ServiceType | null;
  @ApiProperty({ description: 'INR decimal string' }) valueInr: string;
  @ApiProperty() probability: number;
  @ApiProperty({ description: 'valueInr x probability / 100 (INR decimal string)' }) weightedValueInr: string;
  @ApiProperty({ nullable: true, type: String }) expectedClose: string | null;
  @ApiProperty({ enum: DEAL_STATUSES }) status: DealStatusValue;
  @ApiProperty() position: number;
  @ApiProperty({ nullable: true, type: String }) wonAt: string | null;
  @ApiProperty({ nullable: true, type: String }) lostAt: string | null;
  @ApiProperty({ nullable: true, type: String }) lostReason: string | null;
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}

// ----- Pipelines -------------------------------------------------------------

export class StageInputDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(80) name: string;
  @ApiPropertyOptional({ minimum: 0, maximum: 100 }) @IsOptional() @IsInt() @Min(0) @Max(100) probability?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isWon?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isLost?: boolean;
  @ApiPropertyOptional({ example: '#A78BFA' }) @IsOptional() @IsString() @MaxLength(16) color?: string | null;
}

export class CreatePipelineDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(80) name: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isDefault?: boolean;
  @ApiPropertyOptional({ type: [StageInputDto] }) @IsOptional() @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => StageInputDto) stages?: StageInputDto[];
}
export class UpdatePipelineDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(1) @MaxLength(80) name?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isDefault?: boolean;
}

export class UpdateStageDto extends PartialType(StageInputDto) {
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) position?: number;
}

export class ReorderStagesDto {
  @ApiProperty({ format: 'uuid', isArray: true, description: 'Every live stage id of the pipeline, in the new order' })
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('all', { each: true })
  stageIds: string[];
}

export class PipelineStageResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) pipelineId: string;
  @ApiProperty() name: string;
  @ApiProperty() position: number;
  @ApiProperty() probability: number;
  @ApiProperty() isWon: boolean;
  @ApiProperty() isLost: boolean;
  @ApiProperty({ nullable: true, type: String }) color: string | null;
}

export class PipelineResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() isDefault: boolean;
  @ApiProperty({ type: [PipelineStageResponseDto] }) stages: PipelineStageResponseDto[];
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}

export class ListPipelinesQueryDto extends ListQueryDto {}

// ----- Pipeline summary (dashboard / kanban header) ---------------------------

export class PipelineSummaryQueryDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Defaults to the org default pipeline' }) @IsOptional() @EmptyToUndefined() @IsUUID() pipelineId?: string;
  @ApiPropertyOptional({ format: 'uuid', description: 'Only deals owned by this user' }) @IsOptional() @EmptyToUndefined() @IsUUID() ownerId?: string;
}

export class PipelineSummaryStageDto {
  @ApiProperty({ format: 'uuid' }) stageId: string;
  @ApiProperty() name: string;
  @ApiProperty() position: number;
  @ApiProperty() probability: number;
  @ApiProperty() isWon: boolean;
  @ApiProperty() isLost: boolean;
  @ApiProperty({ nullable: true, type: String }) color: string | null;
  @ApiProperty() count: number;
  @ApiProperty({ description: 'Sum of valueInr' }) valueInr: string;
  @ApiProperty({ description: 'Sum of weightedValueInr' }) weightedValueInr: string;
}

export class PipelineSummaryResponseDto {
  @ApiProperty({ format: 'uuid', nullable: true, type: String }) pipelineId: string | null;
  @ApiProperty({ type: [PipelineSummaryStageDto] }) stages: PipelineSummaryStageDto[];
  @ApiProperty({ description: 'Open deals only' }) openCount: number;
  @ApiProperty({ description: 'Open deals value' }) openValueInr: string;
  @ApiProperty({ description: 'Weighted forecast of open deals' }) weightedForecastInr: string;
  @ApiProperty() wonValueInr: string;
}
