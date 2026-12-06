import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { LEAD_ACTIVITY_TYPES, LEAD_SOURCES, LEAD_STATUSES, SERVICE_TYPES } from '@logisaar/shared-types';
import type { LeadActivityType, LeadSource, LeadStatus, ServiceType } from '@logisaar/shared-types';
import { Transform, Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDate,
  IsEmail,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

/** INR amount as a string with up to 2 decimals; numbers are accepted and stringified. */
const ToMoneyString = () => Transform(({ value }) => (typeof value === 'number' ? String(value) : value));
const MONEY = /^\d{1,12}(\.\d{1,2})?$/;
const PHONE = /^\+?[0-9 ()-]{6,20}$/;

export class CreateLeadDto {
  @ApiProperty({ example: 'Sandeep Rath', description: 'Contact person' })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name: string;

  @ApiPropertyOptional({ example: 'sandeep@rathconstructions.in' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() || null : value))
  @IsEmail()
  @MaxLength(254)
  email?: string | null;

  @ApiPropertyOptional({ example: '+919861100101' })
  @IsOptional()
  @Matches(PHONE, { message: 'phone must be a valid phone number' })
  phone?: string | null;

  @ApiPropertyOptional() @IsOptional() @Matches(PHONE) whatsappNumber?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) companyName?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) designation?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsUrl() @MaxLength(500) website?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) industry?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) city?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) state?: string | null;

  @ApiPropertyOptional({ enum: LEAD_SOURCES, default: 'other' })
  @IsOptional()
  @IsIn(LEAD_SOURCES)
  source?: LeadSource;

  @ApiPropertyOptional({ enum: SERVICE_TYPES, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(SERVICE_TYPES, { each: true })
  serviceInterest?: ServiceType[];

  @ApiPropertyOptional({ enum: LEAD_STATUSES, default: 'new' })
  @IsOptional()
  @IsIn(LEAD_STATUSES)
  status?: LeadStatus;

  @ApiPropertyOptional({ minimum: 0, maximum: 100, default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  score?: number;

  @ApiPropertyOptional({ example: '180000.00', description: 'INR' })
  @IsOptional()
  @ToMoneyString()
  @Matches(MONEY, { message: 'estimatedValue must be an amount with up to 2 decimals' })
  estimatedValue?: string | null;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  ownerId?: string | null;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) utmSource?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) utmMedium?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) utmCampaign?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) utmTerm?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) utmContent?: string | null;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) lostReason?: string | null;

  @ApiPropertyOptional({ example: 'Discussed project scope over call' })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  notes?: string | null;

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  nextFollowUpAt?: Date | null;
}

/** PATCH: every field optional. Status changes still produce a status_change activity. */
export class UpdateLeadDto extends PartialType(CreateLeadDto) {}

export class UpdateLeadStatusDto {
  @ApiProperty({ enum: LEAD_STATUSES })
  @IsIn(LEAD_STATUSES)
  status: LeadStatus;

  @ApiPropertyOptional({ description: 'Required when status = lost' })
  @ValidateIf((o: UpdateLeadStatusDto) => o.status === 'lost')
  @IsString()
  @MinLength(2)
  @MaxLength(1000)
  lostReason?: string;
}

export class AssignLeadDto {
  @ApiProperty({ format: 'uuid', nullable: true, description: 'null unassigns' })
  @ValidateIf((_, v) => v !== null)
  @IsUUID()
  ownerId: string | null;
}

export class CreateLeadActivityDto {
  @ApiProperty({ enum: LEAD_ACTIVITY_TYPES })
  @IsIn(LEAD_ACTIVITY_TYPES)
  type: LeadActivityType;

  @ApiPropertyOptional({ description: 'Defaults to a label derived from type' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(5000) description?: string;

  @ApiPropertyOptional({ type: String, format: 'date-time', description: 'Defaults to now' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  occurredAt?: Date;

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}

export class ConvertLeadDto {
  @ApiPropertyOptional({ description: 'Client name; defaults to companyName or lead name' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  clientName?: string;

  @ApiPropertyOptional({ description: 'Company to create/reuse; defaults to lead.companyName or lead name' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  companyName?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Defaults to lead owner, then the current user' })
  @IsOptional()
  @IsUUID()
  accountManagerId?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  createDeal?: boolean;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) dealTitle?: string;

  @ApiPropertyOptional({ description: 'INR; defaults to lead.estimatedValue' })
  @IsOptional()
  @ToMoneyString()
  @Matches(MONEY)
  dealValueInr?: string;

  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() pipelineId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() stageId?: string;

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  expectedClose?: Date;

  @ApiPropertyOptional({ description: 'Optional project name for the client work' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  projectName?: string;

  @ApiPropertyOptional({ description: 'Estimated project completion days; defaults to 30' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  projectDays?: number;
}
