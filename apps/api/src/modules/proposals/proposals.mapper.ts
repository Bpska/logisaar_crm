import type { Organization } from '@prisma/client';
import { isoOrNull, toUserRef } from '../../common/mapping/serialize';
import { resolvePlaceOfSupplyCode } from '../invoices/lib/build-invoice';
import { placeOfSupplyLabel, stateCodeFrom } from '../invoices/lib/gst';
import type { ProposalItemResponseDto, ProposalResponseDto, PublicProposalDto, ProposalViewResponseDto } from './dto/proposal.dto';
import type { ProposalItemRow, ProposalRow } from './proposals.repository';

/** Place-of-supply state code: explicit proposal override, else the client's place of supply / state. */
export function proposalPlaceOfSupplyCode(row: Pick<ProposalRow, 'placeOfSupply' | 'client'>): string | null {
  const override = stateCodeFrom(row.placeOfSupply);
  if (override) return override;
  return row.client ? resolvePlaceOfSupplyCode({ name: row.client.name, gstin: row.client.gstin, stateCode: row.client.stateCode, placeOfSupply: row.client.placeOfSupply, billingAddress: row.client.billingAddress }) : null;
}

export function proposalPublicUrl(baseUrl: string, token: string | null): string | null {
  return token ? `${baseUrl.replace(/\/$/, '')}/p/${token}` : null;
}

export function toProposalItemDto(row: ProposalItemRow): ProposalItemResponseDto {
  return {
    id: row.id,
    proposalId: row.proposalId,
    serviceId: row.serviceId,
    servicePackageId: row.servicePackageId,
    description: row.description,
    billingType: row.billingType,
    quantity: row.quantity.toFixed(2),
    unit: row.unit,
    hsnSac: row.hsnSac,
    unitPrice: row.unitPrice.toFixed(2),
    discount: row.discount.toFixed(2),
    taxRate: row.taxRate.toFixed(2),
    amount: row.amount.toFixed(2),
    position: row.position,
  };
}

export function toProposalDto(row: ProposalRow, publicBaseUrl = ''): ProposalResponseDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    number: row.number,
    title: row.title,
    status: row.status,
    dealId: row.dealId,
    deal: row.deal ? { id: row.deal.id, title: row.deal.title } : null,
    leadId: row.leadId,
    lead: row.lead ? { id: row.lead.id, name: row.lead.name } : null,
    clientId: row.clientId,
    client: row.client ? { id: row.client.id, name: row.client.name } : null,
    createdBy: toUserRef(row.createdBy),
    currency: row.currency,
    subtotal: row.subtotal.toFixed(2),
    discountTotal: row.discountTotal.toFixed(2),
    cgstTotal: row.cgstTotal.toFixed(2),
    sgstTotal: row.sgstTotal.toFixed(2),
    igstTotal: row.igstTotal.toFixed(2),
    taxTotal: row.taxTotal.toFixed(2),
    total: row.total.toFixed(2),
    placeOfSupply: placeOfSupplyLabel(proposalPlaceOfSupplyCode(row)),
    isInterState: row.isInterState,
    validUntil: isoOrNull(row.validUntil),
    sentAt: isoOrNull(row.sentAt),
    viewedAt: isoOrNull(row.viewedAt),
    acceptedAt: isoOrNull(row.acceptedAt),
    rejectedAt: isoOrNull(row.rejectedAt),
    shareToken: row.publicToken,
    publicUrl: publicBaseUrl ? proposalPublicUrl(publicBaseUrl, row.publicToken) : null,
    shareViewCount: row.shareViewCount,
    acceptedByName: row.acceptedByName,
    acceptedByEmail: row.acceptedByEmail,
    acceptedIp: row.acceptedIp,
    rejectionReason: row.rejectionReason,
    acceptedProjectId: row.acceptedProjectId,
    acceptedInvoiceId: row.acceptedInvoiceId,
    introduction: row.introduction,
    terms: row.terms,
    notes: row.notes,
    items: row.items.map(toProposalItemDto),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toProposalViewDto(row: { id: string; viewedAt: Date; ip: string | null; userAgent: string | null }): ProposalViewResponseDto {
  return { id: row.id, viewedAt: row.viewedAt.toISOString(), ip: row.ip, userAgent: row.userAgent };
}

/** Pure: has the validity window passed? */
export function isProposalExpired(row: Pick<ProposalRow, 'status' | 'validUntil'>, now: Date): boolean {
  if (row.status === 'expired') return true;
  if (row.status === 'accepted' || row.status === 'rejected') return false;
  return !!row.validUntil && row.validUntil.getTime() < now.getTime();
}

export type SupplierProfile = Pick<Organization, 'name' | 'legalName' | 'gstin' | 'addressLine1' | 'addressLine2' | 'city' | 'state' | 'pincode' | 'email' | 'phone' | 'logoUrl'>;

export function supplierAddress(org: SupplierProfile): string | null {
  const parts = [org.addressLine1, org.addressLine2, [org.city, org.state].filter(Boolean).join(', '), org.pincode].filter((p) => p && p.trim());
  return parts.length ? parts.join(', ') : null;
}

/** What an unauthenticated viewer may see: no internal notes, creator, deal or lead details. */
export function toPublicProposalDto(row: ProposalRow, org: SupplierProfile, now = new Date()): PublicProposalDto {
  const isExpired = isProposalExpired(row, now);
  return {
    number: row.number,
    title: row.title,
    status: row.status,
    currency: row.currency,
    introduction: row.introduction,
    terms: row.terms,
    validUntil: isoOrNull(row.validUntil),
    sentAt: isoOrNull(row.sentAt),
    isExpired,
    canRespond: (row.status === 'sent' || row.status === 'viewed') && !isExpired,
    supplier: { name: org.name, legalName: org.legalName, gstin: org.gstin, address: supplierAddress(org), email: org.email, phone: org.phone, logoUrl: org.logoUrl },
    customer: { name: row.client?.name ?? row.lead?.companyName ?? row.lead?.name ?? null, gstin: row.client?.gstin ?? null },
    placeOfSupply: placeOfSupplyLabel(proposalPlaceOfSupplyCode(row)),
    isInterState: row.isInterState,
    items: row.items.map((i) => ({
      description: i.description,
      hsnSac: i.hsnSac,
      unit: i.unit,
      billingType: i.billingType,
      quantity: i.quantity.toFixed(2),
      unitPrice: i.unitPrice.toFixed(2),
      discount: i.discount.toFixed(2),
      taxRate: i.taxRate.toFixed(2),
      amount: i.amount.toFixed(2),
    })),
    subtotal: row.subtotal.toFixed(2),
    discountTotal: row.discountTotal.toFixed(2),
    cgstTotal: row.cgstTotal.toFixed(2),
    sgstTotal: row.sgstTotal.toFixed(2),
    igstTotal: row.igstTotal.toFixed(2),
    taxTotal: row.taxTotal.toFixed(2),
    total: row.total.toFixed(2),
    acceptedAt: isoOrNull(row.acceptedAt),
    acceptedByName: row.acceptedByName,
    rejectedAt: isoOrNull(row.rejectedAt),
  };
}
