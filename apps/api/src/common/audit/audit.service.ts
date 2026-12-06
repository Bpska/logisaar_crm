import { Injectable, Logger } from '@nestjs/common';
import type { EntityType, Prisma } from '@prisma/client';
import { RequestContext } from '../context/request-context';
import { PrismaService } from '../prisma/prisma.service';
import type { Db } from '../prisma/prisma.types';
import type { RequestUser } from '../types/request-user';

export type AuditAction = 'create' | 'update' | 'delete' | 'login' | 'logout' | 'convert' | 'export' | (string & {});

export interface AuditEntry {
  actor: Pick<RequestUser, 'id' | 'organizationId'>;
  action: AuditAction;
  /**
   * Null for resources without an EntityType value (roles, teams, settings):
   * then prefix the action with the resource, e.g. `role.update`.
   */
  entityType: EntityType | null;
  entityId: string;
  /** Full row before the change (update/delete). Diffed automatically. */
  before?: object | null;
  /** Full row after the change (create/update). Diffed automatically. */
  after?: object | null;
}

/** Never persisted to audit_logs. */
const REDACTED_KEYS = new Set([
  'passwordHash',
  'refreshTokenHash',
  'credentialsEncrypted',
  'iv',
  'authTag',
  'publicToken',
]);
/** Noise excluded from diffs. */
const IGNORED_KEYS = new Set(['updatedAt']);

function toJsonable(value: unknown): Prisma.InputJsonValue | null {
  if (value === undefined || value === null) return null;
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function clean(row: object | null | undefined): Record<string, unknown> | null {
  if (!row) return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (REDACTED_KEYS.has(k) || IGNORED_KEYS.has(k)) continue;
    // Skip embedded relations (objects/arrays of objects) — audit scalar columns only.
    if (v && typeof v === 'object' && !(v instanceof Date) && !Array.isArray(v) && !isDecimal(v)) continue;
    if (Array.isArray(v) && v.some((x) => x && typeof x === 'object')) continue;
    out[k] = v;
  }
  return toJsonable(out) as Record<string, unknown>;
}

function isDecimal(v: object): boolean {
  return typeof (v as { toFixed?: unknown }).toFixed === 'function' && 'd' in v;
}

/** Returns only changed keys on both sides; full snapshots for create/delete. */
export function diffSnapshots(
  before: object | null | undefined,
  after: object | null | undefined,
): { before: Record<string, unknown> | null; after: Record<string, unknown> | null } {
  const b = clean(before);
  const a = clean(after);
  if (!b || !a) return { before: b, after: a };
  const changedBefore: Record<string, unknown> = {};
  const changedAfter: Record<string, unknown> = {};
  for (const key of new Set([...Object.keys(b), ...Object.keys(a)])) {
    if (JSON.stringify(b[key]) !== JSON.stringify(a[key])) {
      changedBefore[key] = b[key] ?? null;
      changedAfter[key] = a[key] ?? null;
    }
  }
  return { before: changedBefore, after: changedAfter };
}

/**
 * Writes audit_logs rows (who/what/when + before/after diff + ip/UA/requestId).
 * Call it explicitly from services after each create/update/delete — inside the
 * same transaction when there is one (pass `tx` as `db`).
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(entry: AuditEntry, db?: Db): Promise<void> {
    const diff = diffSnapshots(entry.before, entry.after);
    if (/(^|\.)update$/.test(entry.action) && diff.after && Object.keys(diff.after).length === 0) return; // no-op update
    const ctx = RequestContext.get();
    const client = db ?? this.prisma;
    try {
      await client.auditLog.create({
        data: {
          organizationId: entry.actor.organizationId,
          actorId: entry.actor.id,
          action: entry.action,
          entityType: entry.entityType,
          entityId: entry.entityId,
          before: (diff.before ?? undefined) as Prisma.InputJsonValue | undefined,
          after: (diff.after ?? undefined) as Prisma.InputJsonValue | undefined,
          ip: ctx?.ip,
          userAgent: ctx?.userAgent?.slice(0, 500),
          requestId: ctx?.requestId,
        },
      });
    } catch (e) {
      // Inside a transaction the failure must propagate (the tx is aborted anyway).
      if (db) throw e;
      this.logger.error(`Failed to write audit log: ${(e as Error).message}`);
    }
  }
}
