import { ApiProperty } from '@nestjs/swagger';
import { LEAD_ACTIVITY_TYPES, LEAD_SOURCES, LEAD_STATUSES, SERVICE_TYPES } from '@logisaar/shared-types';
import type {
  CompanyRef,
  LeadActivityDto,
  LeadActivityType,
  LeadConversionResult,
  LeadDto,
  LeadSource,
  LeadStatus,
  ServiceType,
  UserRef,
} from '@logisaar/shared-types';
import { ClientResponseDto } from '../../clients/dto/client.dto';

/** Swagger mirror of UserRef (shared-types is the source of truth). */
export class UserRefDto implements UserRef {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() firstName: string;
  @ApiProperty() lastName: string;
  @ApiProperty() email: string;
  @ApiProperty({ nullable: true, type: String, required: false }) avatarUrl?: string | null;
}

/** Response DTOs `implements` the shared contract so API and web can't drift. */
export class LeadResponseDto implements LeadDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) organizationId: string;
  @ApiProperty({ format: 'uuid', nullable: true, type: String }) ownerId: string | null;
  @ApiProperty({ type: UserRefDto, nullable: true }) owner: UserRefDto | null;
  @ApiProperty() name: string;
  @ApiProperty({ nullable: true, type: String }) email: string | null;
  @ApiProperty({ nullable: true, type: String }) phone: string | null;
  @ApiProperty({ nullable: true, type: String }) whatsappNumber: string | null;
  @ApiProperty({ nullable: true, type: String }) companyName: string | null;
  @ApiProperty({ nullable: true, type: String }) designation: string | null;
  @ApiProperty({ nullable: true, type: String }) website: string | null;
  @ApiProperty({ nullable: true, type: String }) industry: string | null;
  @ApiProperty({ nullable: true, type: String }) city: string | null;
  @ApiProperty({ nullable: true, type: String }) state: string | null;
  @ApiProperty({ enum: LEAD_SOURCES }) source: LeadSource;
  @ApiProperty({ enum: SERVICE_TYPES, isArray: true }) serviceInterest: ServiceType[];
  @ApiProperty({ enum: LEAD_STATUSES }) status: LeadStatus;
  @ApiProperty({ minimum: 0, maximum: 100 }) score: number;
  @ApiProperty({ nullable: true, type: String, example: '180000.00' }) estimatedValue: string | null;
  @ApiProperty({ nullable: true, type: String }) utmSource: string | null;
  @ApiProperty({ nullable: true, type: String }) utmMedium: string | null;
  @ApiProperty({ nullable: true, type: String }) utmCampaign: string | null;
  @ApiProperty({ nullable: true, type: String }) utmTerm: string | null;
  @ApiProperty({ nullable: true, type: String }) utmContent: string | null;
  @ApiProperty({ nullable: true, type: String }) lostReason: string | null;
  @ApiProperty({ nullable: true, type: String, required: false }) notes?: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) nextFollowUpAt: string | null;
  @ApiProperty({ description: 'Open lead whose next follow-up is in the past' }) isOverdue: boolean;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) lastContactedAt: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) convertedAt: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'uuid' }) convertedClientId: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ format: 'date-time' }) updatedAt: string;
}

export class LeadActivityResponseDto implements LeadActivityDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) leadId: string;
  @ApiProperty({ enum: LEAD_ACTIVITY_TYPES }) type: LeadActivityType;
  @ApiProperty() title: string;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
  @ApiProperty({ type: Object }) metadata: Record<string, unknown>;
  @ApiProperty({ type: UserRefDto, nullable: true }) user: UserRefDto | null;
  @ApiProperty({ format: 'date-time' }) occurredAt: string;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
}

export class CompanyRefDto implements CompanyRef {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
}

export class LeadConversionResponseDto implements LeadConversionResult {
  @ApiProperty({ type: LeadResponseDto }) lead: LeadResponseDto;
  @ApiProperty({ type: ClientResponseDto }) client: ClientResponseDto;
  @ApiProperty({ type: CompanyRefDto }) company: CompanyRefDto;
  @ApiProperty({ format: 'uuid' }) contactId: string;
  @ApiProperty({ format: 'uuid', nullable: true, type: String }) dealId: string | null;
}
