/**
 * Sales-domain API contracts: service packages, pipeline forecast and the
 * public (no-login) proposal share link. Money is a decimal string (INR).
 * Re-exported from index.ts.
 */
import type { BillingType } from './index';

export interface ServicePackageDto {
  id: string;
  name: string;
  serviceId: string | null;
  service: { id: string; name: string; type: string } | null;
  description: string | null;
  defaultPriceInr: string;
  defaultQty: string;
  unit: string;
  taxRateId: string | null;
  taxRate: { id: string; name: string; rate: string } | null;
  /** GST percent a line from this package uses by default. */
  effectiveGstRate: string;
  gstRate: string;
  hsnSac: string | null;
  billingType: BillingType;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PipelineSummaryStage {
  stageId: string;
  name: string;
  position: number;
  probability: number;
  isWon: boolean;
  isLost: boolean;
  color: string | null;
  count: number;
  valueInr: string;
  weightedValueInr: string;
}

export interface PipelineSummary {
  pipelineId: string | null;
  stages: PipelineSummaryStage[];
  openCount: number;
  openValueInr: string;
  weightedForecastInr: string;
  wonValueInr: string;
}

export const PUBLIC_PROPOSAL_STATUSES = ['draft', 'sent', 'viewed', 'accepted', 'rejected', 'expired'] as const;
export type PublicProposalStatus = (typeof PUBLIC_PROPOSAL_STATUSES)[number];

export interface PublicProposalItem {
  description: string;
  hsnSac: string | null;
  unit: string | null;
  billingType: BillingType;
  quantity: string;
  unitPrice: string;
  discount: string;
  taxRate: string;
  /** Pre-tax line amount. */
  amount: string;
}

/** What an unauthenticated viewer of /p/:token may see (no internal notes, no staff emails). */
export interface PublicProposal {
  number: string;
  title: string;
  status: PublicProposalStatus;
  currency: string;
  introduction: string | null;
  terms: string | null;
  validUntil: string | null;
  sentAt: string | null;
  isExpired: boolean;
  /** True when the viewer can still accept / reject. */
  canRespond: boolean;
  supplier: { name: string; legalName: string | null; gstin: string | null; address: string | null; email: string | null; phone: string | null; logoUrl: string | null };
  customer: { name: string | null; gstin: string | null };
  placeOfSupply: string | null;
  isInterState: boolean;
  items: PublicProposalItem[];
  subtotal: string;
  discountTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  taxTotal: string;
  total: string;
  acceptedAt: string | null;
  acceptedByName: string | null;
  rejectedAt: string | null;
}

export interface ProposalAcceptResult {
  proposal: PublicProposal;
  projectId: string | null;
  invoiceId: string | null;
  dealId: string | null;
}
