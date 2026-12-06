import type { BillingType, UserRef } from '@logisaar/shared-types';

export type ProposalStatus = 'draft' | 'sent' | 'viewed' | 'accepted' | 'rejected' | 'expired';

export interface ProposalItem {
  id: string;
  proposalId: string;
  serviceId: string | null;
  servicePackageId: string | null;
  description: string;
  billingType: BillingType;
  quantity: string;
  unit: string | null;
  hsnSac: string | null;
  unitPrice: string;
  discount: string;
  taxRate: string;
  amount: string;
  position: number;
}

export interface Proposal {
  id: string;
  number: string;
  title: string;
  status: ProposalStatus;
  dealId: string | null;
  deal: { id: string; title: string } | null;
  leadId: string | null;
  lead: { id: string; name: string } | null;
  clientId: string | null;
  client: { id: string; name: string } | null;
  createdBy: UserRef | null;
  currency: string;
  subtotal: string;
  discountTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  taxTotal: string;
  total: string;
  placeOfSupply: string | null;
  isInterState: boolean;
  validUntil: string | null;
  sentAt: string | null;
  viewedAt: string | null;
  acceptedAt: string | null;
  rejectedAt: string | null;
  shareToken: string | null;
  publicUrl: string | null;
  shareViewCount: number;
  acceptedByName: string | null;
  acceptedByEmail: string | null;
  acceptedIp: string | null;
  rejectionReason: string | null;
  acceptedProjectId: string | null;
  acceptedInvoiceId: string | null;
  introduction: string | null;
  terms: string | null;
  notes: string | null;
  items: ProposalItem[];
  createdAt: string;
  updatedAt: string;
}

export interface ProposalView {
  id: string;
  viewedAt: string;
  ip: string | null;
  userAgent: string | null;
}

/** Editable builder line (strings, as typed). */
export interface DraftLine {
  key: string;
  servicePackageId: string | null;
  serviceId: string | null;
  description: string;
  billingType: BillingType;
  quantity: string;
  unit: string;
  hsnSac: string;
  unitPrice: string;
  discount: string;
  taxRate: string;
}
