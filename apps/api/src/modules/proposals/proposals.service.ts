import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import type { Db } from '../../common/prisma/prisma.types';
import { TransactionService } from '../../common/prisma/transaction.service';
import { orgRefs } from '../../common/repository/org-refs';
import type { RequestUser } from '../../common/types/request-user';
import { ClientsRepository } from '../clients/clients.repository';
import { DealsRepository } from '../deals/deals.repository';
import { isInterStateSupply, placeOfSupplyLabel, stateCodeFrom } from '../invoices/lib/gst';
import { effectiveGstRate } from '../service-packages/service-packages.mapper';
import { ServicePackagesRepository } from '../service-packages/service-packages.repository';
import { ServicesRepository } from '../services/services.repository';
import { OrganizationRepository } from '../settings/settings.repository';
import type {
  BuildProposalDto,
  CreateProposalDto,
  ListProposalsQueryDto,
  ProposalItemInputDto,
  ProposalItemResponseDto,
  ProposalResponseDto,
  ProposalStatusValue,
  ProposalViewResponseDto,
  UpdateProposalDto,
  UpdateProposalItemDto,
  UpdateProposalStatusDto,
} from './dto/proposal.dto';
import { proposalPlaceOfSupplyCode, toProposalDto, toProposalItemDto, toProposalViewDto, toPublicProposalDto } from './proposals.mapper';
import { renderProposalPdf } from './proposals.pdf';
import { PROPOSAL_SEARCH_FIELDS, PROPOSAL_SORTABLE, ProposalItemsRepository, ProposalsRepository } from './proposals.repository';
import type { ProposalRow } from './proposals.repository';
import { computeLine, computeTotals } from './proposals.totals';

/** Allowed status moves. `accepted` is final; rejected / expired proposals can be re-drafted. */
export const PROPOSAL_TRANSITIONS: Record<ProposalStatusValue, readonly ProposalStatusValue[]> = {
  draft: ['sent'],
  sent: ['viewed', 'accepted', 'rejected', 'expired'],
  viewed: ['accepted', 'rejected', 'expired'],
  accepted: [],
  rejected: ['draft'],
  expired: ['draft', 'sent'],
};

const LOCKED_STATUSES: readonly ProposalStatusValue[] = ['accepted', 'rejected', 'expired'];

export function buildProposalFilters(query: ListProposalsQueryDto): Prisma.ProposalWhereInput {
  const and: Prisma.ProposalWhereInput[] = [];
  const search = buildSearchWhere(query.q, PROPOSAL_SEARCH_FIELDS);
  if (search) and.push(search);
  if (query.status) and.push({ status: { in: query.status } });
  if (query.clientId) and.push({ clientId: query.clientId });
  if (query.dealId) and.push({ dealId: query.dealId });
  if (query.leadId) and.push({ leadId: query.leadId });
  return and.length ? { AND: and } : {};
}

/** Pure: timestamp columns implied by moving to `next`. */
export function statusTimestamps(next: ProposalStatusValue, now: Date): Prisma.ProposalUncheckedUpdateInput {
  switch (next) {
    case 'sent':
      return { sentAt: now };
    case 'viewed':
      return { viewedAt: now };
    case 'accepted':
      return { acceptedAt: now, rejectedAt: null };
    case 'rejected':
      return { rejectedAt: now };
    case 'draft':
      return { sentAt: null, viewedAt: null, acceptedAt: null, rejectedAt: null };
    default:
      return {};
  }
}

/** A share token: 32 url-safe chars (192 bits). */
export const newShareToken = (): string => randomBytes(24).toString('base64url');

/** A line ready to persist, after catalogue defaults and overrides are merged. */
export interface ResolvedLine {
  servicePackageId: string | null;
  serviceId: string | null;
  description: string;
  billingType: 'one_time' | 'retainer';
  quantity: Prisma.Decimal;
  unitPrice: Prisma.Decimal;
  discount: Prisma.Decimal;
  taxRate: Prisma.Decimal;
  unit: string | null;
  hsnSac: string | null;
}

export interface PackageDefaults {
  id: string;
  name: string;
  description: string | null;
  serviceId: string | null;
  defaultPriceInr: Prisma.Decimal;
  defaultQty: Prisma.Decimal;
  unit: string;
  hsnSac: string | null;
  billingType: 'one_time' | 'retainer';
  effectiveGstRate: string;
}

/** Pure: merges a service package's defaults with the per-line overrides (overrides win). */
export function mergePackageLine(input: ProposalItemInputDto, pkg: PackageDefaults | null): ResolvedLine {
  const description = input.description ?? (pkg ? (pkg.description ? `${pkg.name}\n${pkg.description}` : pkg.name) : undefined);
  const unitPrice = input.unitPrice ?? pkg?.defaultPriceInr;
  if (!description) throw new BadRequestException({ message: 'description is required', details: { field: 'description' } });
  if (unitPrice === undefined) throw new BadRequestException({ message: 'unitPrice is required', details: { field: 'unitPrice' } });
  return {
    servicePackageId: pkg?.id ?? null,
    serviceId: input.serviceId !== undefined ? input.serviceId : (pkg?.serviceId ?? null),
    description,
    billingType: input.billingType ?? pkg?.billingType ?? 'one_time',
    quantity: new Prisma.Decimal(input.quantity ?? pkg?.defaultQty ?? 1),
    unitPrice: new Prisma.Decimal(unitPrice),
    discount: new Prisma.Decimal(input.discount ?? 0),
    taxRate: new Prisma.Decimal(input.taxRate ?? pkg?.effectiveGstRate ?? 18),
    unit: input.unit !== undefined ? input.unit : (pkg?.unit ?? null),
    hsnSac: input.hsnSac !== undefined ? input.hsnSac : (pkg?.hsnSac ?? null),
  };
}

@Injectable()
export class ProposalsService {
  constructor(
    private readonly proposals: ProposalsRepository,
    private readonly items: ProposalItemsRepository,
    private readonly clients: ClientsRepository,
    private readonly deals: DealsRepository,
    private readonly services: ServicesRepository,
    private readonly packages: ServicePackagesRepository,
    private readonly orgs: OrganizationRepository,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
    private readonly config: ConfigService,
  ) {}

  /** Base URL of the web app, used for the public `/p/:token` link. */
  get publicWebUrl(): string {
    return (this.config.get<string>('PUBLIC_WEB_URL') ?? this.config.get<string>('WEB_URL') ?? 'http://localhost:5173').replace(/\/$/, '');
  }

  private dto(row: ProposalRow): ProposalResponseDto {
    return toProposalDto(row, this.publicWebUrl);
  }

  async list(user: RequestUser, query: ListProposalsQueryDto): Promise<PaginatedResponse<ProposalResponseDto>> {
    const { rows, total } = await this.proposals.findPage(user.organizationId, {
      where: buildProposalFilters(query),
      ...buildListArgs(query, { sortable: PROPOSAL_SORTABLE, defaultSort: '-createdAt' }),
    });
    return paginate(rows.map((r) => this.dto(r)), total, query);
  }

  async get(user: RequestUser, id: string): Promise<ProposalResponseDto> {
    return this.dto(await this.proposals.findOneOrFail(user.organizationId, id));
  }

  create(user: RequestUser, dto: CreateProposalDto): Promise<ProposalResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      await this.assertRefs(orgId, dto, db);
      const { items, placeOfSupply, ...rest } = dto;
      const clientId = dto.clientId ?? (dto.dealId ? ((await this.deals.findOne(orgId, dto.dealId, db))?.clientId ?? null) : null);
      const number = await this.proposals.nextNumber(orgId, new Date().getUTCFullYear(), db);
      const created = await this.proposals.create(orgId, { ...rest, clientId, placeOfSupply: normalisePos(placeOfSupply), number, createdById: user.id }, db);
      if (items?.length) await this.writeItems(orgId, created.id, items, db);
      const full = await this.recalculate(orgId, created.id, db);
      await this.audit.record({ actor: user, action: 'create', entityType: 'proposal', entityId: created.id, after: full }, db);
      return this.dto(full);
    });
  }

  /** Builder: one or more catalogue packages (with qty / price / tax overrides) plus optional custom lines. */
  build(user: RequestUser, dto: BuildProposalDto): Promise<ProposalResponseDto> {
    const { packages, customItems, ...rest } = dto;
    return this.create(user, { ...rest, items: [...packages, ...(customItems ?? [])] });
  }

  update(user: RequestUser, id: string, dto: UpdateProposalDto): Promise<ProposalResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const before = await this.proposals.findOneOrFail(orgId, id, db);
      await this.assertRefs(orgId, dto, db);
      const { items, placeOfSupply, ...rest } = dto;
      if (items || placeOfSupply !== undefined || dto.clientId !== undefined) this.assertEditable(before);
      await this.proposals.update(orgId, id, { ...rest, ...(placeOfSupply !== undefined ? { placeOfSupply: normalisePos(placeOfSupply) } : {}) }, db);
      if (items) {
        await this.items.softDeleteAll(orgId, id, db);
        await this.writeItems(orgId, id, items, db);
      }
      const after = await this.recalculate(orgId, id, db);
      await this.audit.record({ actor: user, action: 'update', entityType: 'proposal', entityId: id, before, after }, db);
      return this.dto(after);
    });
  }

  changeStatus(user: RequestUser, id: string, dto: UpdateProposalStatusDto): Promise<ProposalResponseDto> {
    if (dto.status === 'sent') return this.send(user, id);
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const before = await this.proposals.findOneOrFail(orgId, id, db);
      if (!PROPOSAL_TRANSITIONS[before.status].includes(dto.status)) {
        throw new ConflictException({ message: `Cannot move a ${before.status} proposal to ${dto.status}`, details: { from: before.status, to: dto.status } });
      }
      const after = await this.proposals.update(orgId, id, { status: dto.status, ...statusTimestamps(dto.status, new Date()) }, db);
      await this.audit.record({ actor: user, action: 'update', entityType: 'proposal', entityId: id, before, after }, db);
      return this.dto(after);
    });
  }

  /**
   * Marks the proposal sent and makes sure it has a share token. Draft / expired -> sent;
   * a sent or viewed proposal is "re-sent" (same link, status unchanged).
   */
  send(user: RequestUser, id: string): Promise<ProposalResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const before = await this.proposals.findOneOrFail(orgId, id, db);
      const resend = before.status === 'sent' || before.status === 'viewed';
      if (!resend && !PROPOSAL_TRANSITIONS[before.status].includes('sent')) {
        throw new ConflictException({ message: `Cannot send a ${before.status} proposal`, details: { from: before.status, to: 'sent' } });
      }
      if (before.items.length === 0) throw new BadRequestException({ message: 'Add at least one line item before sending', details: { field: 'items' } });
      if (before.validUntil && before.validUntil.getTime() < Date.now()) {
        throw new BadRequestException({ message: 'validUntil is in the past; extend it before sending', details: { field: 'validUntil' } });
      }
      const after = await this.proposals.update(
        orgId,
        id,
        { publicToken: before.publicToken ?? newShareToken(), ...(resend ? {} : { status: 'sent' as const, ...statusTimestamps('sent', new Date()) }) },
        db,
      );
      await this.audit.record({ actor: user, action: resend ? 'proposal.resend' : 'update', entityType: 'proposal', entityId: id, before, after }, db);
      return this.dto(after);
    });
  }

  async listViews(user: RequestUser, id: string): Promise<ProposalViewResponseDto[]> {
    await this.proposals.findOneOrFail(user.organizationId, id);
    return (await this.proposals.listViews(user.organizationId, id)).map(toProposalViewDto);
  }

  async pdf(user: RequestUser, id: string): Promise<{ buffer: Buffer; filename: string }> {
    const row = await this.proposals.findOneOrFail(user.organizationId, id);
    const org = await this.orgs.findOrFail(user.organizationId);
    const buffer = await renderProposalPdf(toPublicProposalDto(row, org), {
      acceptedByEmail: row.acceptedByEmail,
      acceptedIp: row.acceptedIp,
      footer: row.publicToken ? `View and accept online: ${this.publicWebUrl}/p/${row.publicToken}` : undefined,
    });
    return { buffer, filename: `${row.number}.pdf` };
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const before = await this.proposals.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'delete', entityType: 'proposal', entityId: id, before }, db);
    });
  }

  // ----- Line items --------------------------------------------------------

  addItem(user: RequestUser, proposalId: string, dto: ProposalItemInputDto): Promise<ProposalResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const before = await this.proposals.findOneOrFail(orgId, proposalId, db);
      this.assertEditable(before);
      await this.writeItems(orgId, proposalId, [{ ...dto, position: dto.position ?? before.items.length }], db);
      const after = await this.recalculate(orgId, proposalId, db);
      await this.audit.record({ actor: user, action: 'update', entityType: 'proposal', entityId: proposalId, before, after }, db);
      return this.dto(after);
    });
  }

  updateItem(user: RequestUser, proposalId: string, itemId: string, dto: UpdateProposalItemDto): Promise<ProposalResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const before = await this.proposals.findOneOrFail(orgId, proposalId, db);
      this.assertEditable(before);
      const item = await this.items.findFirst(orgId, { id: itemId, proposalId }, db);
      if (!item) throw new BadRequestException({ message: 'Item not found on this proposal', details: { field: 'itemId' } });
      const packageChanged = !!dto.servicePackageId && dto.servicePackageId !== item.servicePackageId;
      const merged: ProposalItemInputDto = packageChanged
        ? dto
        : {
            servicePackageId: dto.servicePackageId === null ? null : item.servicePackageId,
            serviceId: dto.serviceId !== undefined ? dto.serviceId : item.serviceId,
            description: dto.description ?? item.description,
            billingType: dto.billingType ?? item.billingType,
            quantity: dto.quantity ?? item.quantity.toNumber(),
            unitPrice: dto.unitPrice ?? item.unitPrice.toFixed(2),
            discount: dto.discount ?? item.discount.toFixed(2),
            taxRate: dto.taxRate ?? item.taxRate.toNumber(),
            unit: dto.unit !== undefined ? dto.unit : item.unit,
            hsnSac: dto.hsnSac !== undefined ? dto.hsnSac : item.hsnSac,
          };
      const line = await this.resolveLine(orgId, packageChanged ? merged : { ...merged, servicePackageId: null }, db);
      if (!packageChanged) line.servicePackageId = merged.servicePackageId ?? null;
      const amounts = computeLine(line);
      await this.items.update(orgId, itemId, { ...line, discount: amounts.discount, amount: amounts.amount, ...(dto.position !== undefined ? { position: dto.position } : {}) }, db);
      const after = await this.recalculate(orgId, proposalId, db);
      await this.audit.record({ actor: user, action: 'update', entityType: 'proposal', entityId: proposalId, before, after }, db);
      return this.dto(after);
    });
  }

  removeItem(user: RequestUser, proposalId: string, itemId: string): Promise<ProposalResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const before = await this.proposals.findOneOrFail(orgId, proposalId, db);
      this.assertEditable(before);
      if (!before.items.some((i) => i.id === itemId)) throw new BadRequestException({ message: 'Item not found on this proposal', details: { field: 'itemId' } });
      await this.items.softDelete(orgId, itemId, db);
      const after = await this.recalculate(orgId, proposalId, db);
      await this.audit.record({ actor: user, action: 'update', entityType: 'proposal', entityId: proposalId, before, after }, db);
      return this.dto(after);
    });
  }

  async listItems(user: RequestUser, proposalId: string): Promise<ProposalItemResponseDto[]> {
    return (await this.proposals.findOneOrFail(user.organizationId, proposalId)).items.map(toProposalItemDto);
  }

  // ----- Internals ---------------------------------------------------------

  /**
   * Re-reads the live items, works out intra- vs inter-state supply (org state vs the
   * proposal's place of supply / client state), recomputes the GST totals and persists them.
   */
  private async recalculate(orgId: string, proposalId: string, db: Db): Promise<ProposalRow> {
    const row = await this.proposals.findOneOrFail(orgId, proposalId, db);
    const org = await this.orgs.findOrFail(orgId, db);
    const isInterState = isInterStateSupply(org.stateCode, proposalPlaceOfSupplyCode(row));
    const totals = computeTotals(row.items, { isInterState });
    return this.proposals.update(orgId, proposalId, { ...totals, isInterState }, db);
  }

  private async resolveLine(orgId: string, input: ProposalItemInputDto, db: Db): Promise<ResolvedLine> {
    let pkg: PackageDefaults | null = null;
    if (input.servicePackageId) {
      const row = await this.packages.findOne(orgId, input.servicePackageId, db);
      if (!row) throw new BadRequestException({ message: 'servicePackageId not found', details: { field: 'servicePackageId' } });
      if (!row.isActive) throw new BadRequestException({ message: 'Service package is inactive', details: { field: 'servicePackageId' } });
      pkg = { ...row, effectiveGstRate: effectiveGstRate(row) };
    }
    const line = mergePackageLine(input, pkg);
    if (line.serviceId && line.serviceId !== pkg?.serviceId) await this.assertService(orgId, line.serviceId, db);
    return line;
  }

  private async writeItems(orgId: string, proposalId: string, inputs: ProposalItemInputDto[], db: Db): Promise<void> {
    for (const [index, input] of inputs.entries()) {
      const line = await this.resolveLine(orgId, input, db);
      const amounts = computeLine(line);
      await this.items.create(orgId, { proposalId, ...line, discount: amounts.discount, amount: amounts.amount, position: input.position ?? index }, db);
    }
  }

  private assertEditable(row: ProposalRow): void {
    if (LOCKED_STATUSES.includes(row.status)) {
      throw new ConflictException({ message: `A ${row.status} proposal cannot be edited`, details: { status: row.status } });
    }
  }

  private async assertService(orgId: string, serviceId: string, db: Db): Promise<void> {
    if (!(await this.services.exists(orgId, serviceId, db))) {
      throw new BadRequestException({ message: 'serviceId not found', details: { field: 'serviceId' } });
    }
  }

  private async assertRefs(orgId: string, dto: Partial<CreateProposalDto>, db: Db): Promise<void> {
    const bad = (field: string) => new BadRequestException({ message: `${field} not found`, details: { field } });
    if (dto.clientId && !(await this.clients.exists(orgId, dto.clientId, db))) throw bad('clientId');
    if (dto.dealId && !(await this.deals.exists(orgId, dto.dealId, db))) throw bad('dealId');
    if (dto.leadId && !(await orgRefs(db, orgId).lead(dto.leadId))) throw bad('leadId');
  }
}

/** "29" | "29-Karnataka" -> "29-Karnataka"; null / empty clears the override. */
function normalisePos(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  const code = stateCodeFrom(value);
  return code ? placeOfSupplyLabel(code) : null;
}
