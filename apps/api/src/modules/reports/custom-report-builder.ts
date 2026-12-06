import { BadRequestException } from '@nestjs/common';
import type { Permission } from '@logisaar/shared-types';
import { ClientStatus, InvoiceStatus, LeadSource, LeadStatus, OnboardingStage, Priority, ProjectStatus, RiskLevel, TaskStatus } from '@prisma/client';
import { CUSTOM_REPORT_ENTITY_NAMES, MAX_CUSTOM_REPORT_FIELDS } from './dto/custom-report.dto';
import type { CustomReportEntity } from './dto/custom-report.dto';

/**
 * Custom report builder: the ONLY place that decides which entities / columns a user may query.
 * User input is never turned into SQL: entity names map to a Prisma delegate (custom-reports.repository)
 * and field names are checked against this hard-coded allow-list before they are used as keys of
 * Prisma's typed `select` / `where` / `by` objects. Secrets (tokens, password hashes, Razorpay ids,
 * PAN, …) are deliberately absent.
 */
export type FieldKind = 'string' | 'uuid' | 'number' | 'decimal' | 'date' | 'boolean' | { enum: readonly string[] };

export interface EntityDefinition {
  /** Read permission required on top of reports:read. */
  permission: Permission;
  fields: Readonly<Record<string, FieldKind>>;
}

const e = (o: Record<string, string>): FieldKind => ({ enum: Object.values(o) });
const audit = { id: 'uuid', createdAt: 'date', updatedAt: 'date' } as const;

export const CUSTOM_REPORT_ENTITIES: Readonly<Record<CustomReportEntity, EntityDefinition>> = {
  leads: {
    permission: 'leads:read',
    fields: {
      ...audit,
      name: 'string',
      email: 'string',
      phone: 'string',
      companyName: 'string',
      designation: 'string',
      industry: 'string',
      city: 'string',
      state: 'string',
      source: e(LeadSource),
      status: e(LeadStatus),
      score: 'number',
      estimatedValue: 'decimal',
      ownerId: 'uuid',
      utmSource: 'string',
      utmMedium: 'string',
      utmCampaign: 'string',
      lostReason: 'string',
      nextFollowUpAt: 'date',
      lastContactedAt: 'date',
      convertedAt: 'date',
    },
  },
  clients: {
    permission: 'clients:read',
    fields: {
      ...audit,
      name: 'string',
      industry: 'string',
      email: 'string',
      phone: 'string',
      website: 'string',
      status: e(ClientStatus),
      onboardingStage: e(OnboardingStage),
      healthScore: 'number',
      accountManagerId: 'uuid',
      contractStart: 'date',
      contractEnd: 'date',
      gstin: 'string',
      stateCode: 'string',
      city: 'string',
      state: 'string',
      country: 'string',
      portalEnabled: 'boolean',
      churnedAt: 'date',
    },
  },
  projects: {
    permission: 'projects:read',
    fields: {
      ...audit,
      name: 'string',
      code: 'string',
      clientId: 'uuid',
      serviceId: 'uuid',
      managerId: 'uuid',
      status: e(ProjectStatus),
      priority: e(Priority),
      startDate: 'date',
      dueDate: 'date',
      completedAt: 'date',
      budget: 'decimal',
      progressPercent: 'number',
      riskLevel: e(RiskLevel),
      isClientVisible: 'boolean',
    },
  },
  invoices: {
    permission: 'invoices:read',
    fields: {
      ...audit,
      invoiceNumber: 'string',
      clientId: 'uuid',
      projectId: 'uuid',
      status: e(InvoiceStatus),
      currency: 'string',
      issueDate: 'date',
      dueDate: 'date',
      subtotal: 'decimal',
      discountTotal: 'decimal',
      taxTotal: 'decimal',
      total: 'decimal',
      amountPaid: 'decimal',
      balanceDue: 'decimal',
      placeOfSupply: 'string',
      isInterState: 'boolean',
      billingName: 'string',
      sentAt: 'date',
      paidAt: 'date',
    },
  },
  tasks: {
    permission: 'tasks:read',
    fields: {
      ...audit,
      title: 'string',
      projectId: 'uuid',
      milestoneId: 'uuid',
      assigneeId: 'uuid',
      status: e(TaskStatus),
      priority: e(Priority),
      startDate: 'date',
      dueDate: 'date',
      completedAt: 'date',
      estimateHours: 'decimal',
      isClientVisible: 'boolean',
    },
  },
};

export const isGroupable = (k: FieldKind): boolean => k === 'string' || k === 'uuid' || k === 'boolean' || typeof k === 'object';
export const isNumeric = (k: FieldKind): boolean => k === 'number' || k === 'decimal';
const kindName = (k: FieldKind): string => (typeof k === 'object' ? 'enum' : k);

/** Validated, Prisma-ready query spec. `where` / `select` keys are allow-listed column names only. */
export interface CustomReportQuery {
  entity: CustomReportEntity;
  fields: string[];
  select: Record<string, true>;
  where: Record<string, unknown>;
  groupBy: string | null;
  sumFields: string[];
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Op = 'eq' | 'in' | 'gte' | 'lte' | 'contains';
const MAX_IN = 100;

function bad(message: string, details: Record<string, unknown>): BadRequestException {
  return new BadRequestException({ message, details });
}

function allowedOps(kind: FieldKind): readonly Op[] {
  if (kind === 'string') return ['eq', 'in', 'contains'];
  if (kind === 'uuid' || typeof kind === 'object') return ['eq', 'in'];
  if (kind === 'boolean') return ['eq'];
  return ['eq', 'in', 'gte', 'lte'];
}

/** Pure: checks one filter value against the column kind and returns the Prisma-typed value. */
export function coerceValue(field: string, kind: FieldKind, v: unknown): string | number | boolean | Date {
  const fail = () => bad(`Invalid value for filter \`${field}\` (expected ${kindName(kind)})`, { field: `filters.${field}`, value: v });
  if (typeof kind === 'object') {
    if (typeof v !== 'string' || !kind.enum.includes(v)) throw bad(`Invalid value for filter \`${field}\``, { field: `filters.${field}`, allowed: kind.enum });
    return v;
  }
  switch (kind) {
    case 'string':
      if (typeof v !== 'string' || v.length > 500) throw fail();
      return v;
    case 'uuid':
      if (typeof v !== 'string' || !UUID_RE.test(v)) throw fail();
      return v;
    case 'boolean':
      if (typeof v !== 'boolean') throw fail();
      return v;
    case 'number': {
      const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
      if (typeof n !== 'number' || !Number.isInteger(n)) throw fail();
      return n;
    }
    case 'decimal': {
      const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
      if (typeof n !== 'number' || !Number.isFinite(n)) throw fail();
      return n;
    }
    case 'date': {
      if (typeof v !== 'string' && typeof v !== 'number') throw fail();
      const d = new Date(v);
      if (Number.isNaN(d.getTime())) throw fail();
      return d;
    }
  }
}

/** Pure: `{ status: 'new', score: { gte: 50 } }` → Prisma where (allow-listed columns only). */
export function buildWhere(def: EntityDefinition, filters: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const where: Record<string, unknown> = {};
  if (!filters) return where;
  if (typeof filters !== 'object' || Array.isArray(filters)) throw bad('filters must be an object', { field: 'filters' });
  for (const [field, raw] of Object.entries(filters)) {
    const kind = Object.hasOwn(def.fields, field) ? def.fields[field] : undefined;
    if (!kind) throw bad(`Unknown filter field \`${field}\``, { field: `filters.${field}`, allowed: Object.keys(def.fields) });
    const isOpObject = typeof raw === 'object' && raw !== null && !Array.isArray(raw);
    if (!isOpObject) {
      where[field] = coerceValue(field, kind, raw);
      continue;
    }
    const ops = Object.entries(raw as Record<string, unknown>);
    if (!ops.length) throw bad(`Empty filter for \`${field}\``, { field: `filters.${field}` });
    const out: Record<string, unknown> = {};
    for (const [op, value] of ops) {
      if (!(allowedOps(kind) as readonly string[]).includes(op)) throw bad(`Operator \`${op}\` is not allowed on \`${field}\``, { field: `filters.${field}`, allowed: allowedOps(kind) });
      if (op === 'in') {
        if (!Array.isArray(value) || value.length === 0 || value.length > MAX_IN) throw bad(`\`in\` on \`${field}\` needs 1-${MAX_IN} values`, { field: `filters.${field}` });
        out.in = value.map((v) => coerceValue(field, kind, v));
      } else if (op === 'contains') {
        out.contains = coerceValue(field, kind, value);
        out.mode = 'insensitive';
      } else {
        out[op === 'eq' ? 'equals' : op] = coerceValue(field, kind, value);
      }
    }
    where[field] = out;
  }
  return where;
}

/** Pure: validates entity / fields / filters / groupBy and returns the typed query spec. */
export function buildCustomReportQuery(input: { entity: string; fields: string[]; filters?: Record<string, unknown> | null; groupBy?: string | null }): CustomReportQuery {
  if (!(CUSTOM_REPORT_ENTITY_NAMES as readonly string[]).includes(input.entity)) {
    throw bad(`Unknown entity \`${input.entity}\``, { field: 'entity', allowed: CUSTOM_REPORT_ENTITY_NAMES });
  }
  const entity = input.entity as CustomReportEntity;
  const def = CUSTOM_REPORT_ENTITIES[entity];
  if (!Array.isArray(input.fields) || input.fields.length === 0 || input.fields.length > MAX_CUSTOM_REPORT_FIELDS) {
    throw bad(`fields must list 1-${MAX_CUSTOM_REPORT_FIELDS} columns`, { field: 'fields' });
  }
  const fields = [...new Set(input.fields)];
  const unknown = fields.filter((f) => typeof f !== 'string' || !Object.hasOwn(def.fields, f));
  if (unknown.length) throw bad(`Unknown field(s) for ${entity}: ${unknown.join(', ')}`, { field: 'fields', unknown, allowed: Object.keys(def.fields) });

  let groupBy: string | null = null;
  if (input.groupBy) {
    const kind = Object.hasOwn(def.fields, input.groupBy) ? def.fields[input.groupBy] : undefined;
    if (!kind || !isGroupable(kind)) {
      throw bad(`Cannot group ${entity} by \`${input.groupBy}\``, { field: 'groupBy', allowed: Object.entries(def.fields).filter(([, k]) => isGroupable(k)).map(([f]) => f) });
    }
    groupBy = input.groupBy;
  }

  return {
    entity,
    fields,
    select: Object.fromEntries(fields.map((f) => [f, true as const])),
    where: buildWhere(def, input.filters),
    groupBy,
    sumFields: fields.filter((f) => isNumeric(def.fields[f] as FieldKind)),
  };
}

/** For GET /reports/custom/entities: the allow-list, so the UI can build the picker. */
export function describeEntities(): { entity: CustomReportEntity; permission: string; fields: { name: string; kind: string; values?: string[]; groupable: boolean }[] }[] {
  return CUSTOM_REPORT_ENTITY_NAMES.map((entity) => {
    const def = CUSTOM_REPORT_ENTITIES[entity];
    return {
      entity,
      permission: def.permission,
      fields: Object.entries(def.fields).map(([name, kind]) => ({
        name,
        kind: kindName(kind),
        ...(typeof kind === 'object' ? { values: [...kind.enum] } : {}),
        groupable: isGroupable(kind),
      })),
    };
  });
}
