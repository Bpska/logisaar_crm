import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { ListQueryDto, ToArray } from '../../../common/pagination/list-query.dto';

export const PORTAL_APPROVAL_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type PortalApprovalStatus = (typeof PORTAL_APPROVAL_STATUSES)[number];

export class DecideApprovalDto {
  @ApiProperty({ enum: ['approved', 'rejected'] }) @IsIn(['approved', 'rejected']) decision: 'approved' | 'rejected';
  @ApiPropertyOptional({ description: 'Optional comment, kept on the project timeline' }) @IsOptional() @IsString() @MaxLength(2000) comment?: string;
}

export class ListPortalApprovalsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: PORTAL_APPROVAL_STATUSES, isArray: true }) @IsOptional() @ToArray() @IsIn(PORTAL_APPROVAL_STATUSES, { each: true }) status?: PortalApprovalStatus[];
}

export class ListPortalProjectsQueryDto extends ListQueryDto {}
export class ListPortalFilesQueryDto extends ListQueryDto {}
export class ListPortalInvoicesQueryDto extends ListQueryDto {}
export class ListPortalSeoReportsQueryDto extends ListQueryDto {}

export class PortalBrandingQueryDto {
  @ApiPropertyOptional({ description: 'Organization slug (from the portal login URL); omitted on a single-tenant deployment' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  organizationSlug?: string;
}

/** Public, pre-auth subset: nothing here is specific to a client or a user. */
export class PortalBrandingDto {
  @ApiProperty() organizationName: string;
  @ApiProperty({ nullable: true, type: String }) logoUrl: string | null;
  @ApiProperty() primaryColor: string;
  @ApiProperty({ nullable: true, type: String }) portalWelcomeMessage: string | null;
}

class PersonRefDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() firstName: string;
  @ApiProperty() lastName: string;
  @ApiProperty() email: string;
}

export class PortalClientDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty({ nullable: true, type: String }) email: string | null;
  @ApiProperty({ nullable: true, type: String }) phone: string | null;
  @ApiProperty({ nullable: true, type: String }) industry: string | null;
  @ApiProperty() status: string;
  @ApiProperty() onboardingStage: string;
  @ApiProperty({ nullable: true, type: String }) gstin: string | null;
  @ApiProperty({ nullable: true, type: String }) stateCode: string | null;
  @ApiProperty({ nullable: true, type: String }) billingAddress: string | null;
  @ApiProperty({ type: PersonRefDto, nullable: true }) accountManager: PersonRefDto | null;
}

export class PortalMeDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() email: string;
  @ApiProperty({ type: PortalClientDto }) client: PortalClientDto;
  @ApiProperty({ type: Object }) organization: { name: string; logoUrl: string | null; primaryColor: string; portalWelcomeMessage: string | null };
}

export class PortalMilestoneDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) projectId: string;
  @ApiProperty() name: string;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
  @ApiProperty() status: string;
  @ApiProperty({ nullable: true, type: String }) approvalStatus: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) dueDate: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) completedAt: string | null;
}

export class PortalProjectDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty({ nullable: true, type: String }) code: string | null;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
  @ApiProperty() clientId: string;
  @ApiProperty({ type: Object, nullable: true }) service: { id: string; name: string } | null;
  @ApiProperty({ type: PersonRefDto, nullable: true }) manager: PersonRefDto | null;
  @ApiProperty() status: string;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) startDate: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) dueDate: string | null;
  @ApiProperty({ minimum: 0, maximum: 100 }) progressPercent: number;
  @ApiProperty({ type: [PortalMilestoneDto] }) milestones: PortalMilestoneDto[];
  @ApiProperty({ format: 'date-time' }) createdAt: string;
}

export class PortalFileDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() mimeType: string;
  @ApiProperty() size: number;
  @ApiProperty({ nullable: true, type: String, description: 'Download URL (null until the files module issues signed URLs)' }) url: string | null;
  @ApiProperty({ nullable: true, type: String }) folder: string | null;
  @ApiProperty({ type: PersonRefDto, nullable: true }) uploadedBy: PersonRefDto | null;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
}

export class PortalApprovalDto {
  @ApiProperty({ format: 'uuid', description: 'Milestone id' }) id: string;
  @ApiProperty() title: string;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
  @ApiProperty({ nullable: true, type: String }) projectName: string | null;
  @ApiProperty({ format: 'uuid' }) projectId: string;
  @ApiProperty({ enum: PORTAL_APPROVAL_STATUSES }) status: PortalApprovalStatus;
  @ApiProperty({ format: 'date-time' }) requestedAt: string;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) decidedAt: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) dueDate: string | null;
}

export class PortalSeoReportDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: '2026-10' }) period: string;
  @ApiProperty({ type: Object }) metrics: Record<string, unknown>;
  @ApiProperty({ nullable: true, type: String }) reportUrl: string | null;
  @ApiProperty({ format: 'date-time' }) publishedAt: string;
}
