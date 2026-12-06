import type { Prisma } from '@prisma/client';
import { isoOrNull, jsonObject, toUserRef } from '../../common/mapping/serialize';
import type { UserRefRow } from '../../common/mapping/serialize';
import type { InvoiceResponseDto } from '../invoices/dto/invoice-response.dto';
import type { PortalApprovalDto, PortalApprovalStatus, PortalBrandingDto, PortalClientDto, PortalFileDto, PortalProjectDto, PortalSeoReportDto } from './dto/portal.dto';
import type { PortalApprovalRow, PortalFileRow, PortalProjectRow } from './portal.repository';

function personRef(user: UserRefRow | null) {
  const ref = toUserRef(user);
  return ref ? { id: ref.id, name: ref.name, firstName: ref.firstName, lastName: ref.lastName, email: ref.email } : null;
}

export function toPortalClientDto(row: {
  id: string; name: string; email: string | null; phone: string | null; industry: string | null; status: string; onboardingStage: string;
  gstin: string | null; stateCode: string | null; billingAddress: string | null; accountManager: UserRefRow | null;
}): PortalClientDto {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    industry: row.industry,
    status: row.status,
    onboardingStage: row.onboardingStage,
    gstin: row.gstin,
    stateCode: row.stateCode,
    billingAddress: row.billingAddress,
    accountManager: personRef(row.accountManager),
  };
}

export function toPortalProjectDto(row: PortalProjectRow): PortalProjectDto {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    description: row.description,
    clientId: row.clientId,
    service: row.service,
    manager: personRef(row.manager),
    status: row.status,
    startDate: isoOrNull(row.startDate),
    dueDate: isoOrNull(row.dueDate),
    progressPercent: row.progressPercent,
    milestones: row.milestones.map((m) => ({
      id: m.id,
      projectId: m.projectId,
      name: m.name,
      description: m.description,
      status: m.status,
      approvalStatus: m.approvalStatus,
      dueDate: isoOrNull(m.dueDate),
      completedAt: isoOrNull(m.completedAt),
    })),
    createdAt: row.createdAt.toISOString(),
  };
}

export function toPortalFileDto(row: PortalFileRow, url: string): PortalFileDto {
  return {
    id: row.id,
    name: row.originalName,
    mimeType: row.mimeType,
    size: row.sizeBytes,
    url,
    folder: row.folder,
    uploadedBy: personRef(row.uploadedBy),
    createdAt: row.createdAt.toISOString(),
  };
}

/** Web shows approved/rejected; the DB column says approved/changes_requested. */
export function toPortalApprovalStatus(status: string): PortalApprovalStatus {
  if (status === 'approved') return 'approved';
  if (status === 'changes_requested') return 'rejected';
  return 'pending';
}

export function toPortalApprovalDto(row: PortalApprovalRow): PortalApprovalDto {
  const status = toPortalApprovalStatus(row.approvalStatus);
  return {
    id: row.id,
    title: row.name,
    description: row.description,
    projectName: row.project.name,
    projectId: row.projectId,
    status,
    requestedAt: row.createdAt.toISOString(),
    decidedAt: status === 'pending' ? null : (isoOrNull(row.approvedAt) ?? row.updatedAt.toISOString()),
    dueDate: isoOrNull(row.dueDate),
  };
}

/** Invoices for the portal: staff-only attribution is removed from payments. */
export function toPortalInvoiceDto(dto: InvoiceResponseDto): InvoiceResponseDto {
  return { ...dto, payments: dto.payments.map((p) => ({ ...p, recordedBy: null })) };
}

export function toPortalBrandingDto(org: { name: string; logoUrl: string | null; primaryColor: string; portalWelcomeMessage: string | null }): PortalBrandingDto {
  return { organizationName: org.name, logoUrl: org.logoUrl, primaryColor: org.primaryColor, portalWelcomeMessage: org.portalWelcomeMessage };
}

/** Only published reports ever reach here (filtered in PortalRepository.seoReportsPage); never staff-only drafts. */
export function toPortalSeoReportDto(row: Prisma.SeoReportGetPayload<object>): PortalSeoReportDto {
  return {
    id: row.id,
    period: row.period,
    metrics: jsonObject(row.metrics),
    reportUrl: row.reportUrl,
    publishedAt: isoOrNull(row.publishedAt) ?? row.createdAt.toISOString(),
  };
}
