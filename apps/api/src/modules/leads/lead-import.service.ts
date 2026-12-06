import { BadRequestException, ForbiddenException, Injectable, PayloadTooLargeException } from '@nestjs/common';
import { LEAD_IMPORT_FIELDS } from '@logisaar/shared-types';
import type { DuplicateResolutionChoice, LeadImportPreview, LeadImportResult, ServiceType } from '@logisaar/shared-types';
import { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { jsonObject } from '../../common/mapping/serialize';
import { TransactionService } from '../../common/prisma/transaction.service';
import { isOwnOnly } from '../../common/scope/record-scope';
import type { RequestUser } from '../../common/types/request-user';
import { UsersRepository } from '../users/users.repository';
import type { ImportLeadsDto, ImportMapping, ResolveImportDto } from './dto/lead-capture.dto';
import type { ImportBatchRow, ImportDuplicateRow } from './lead-capture.repository';
import { LeadImportBatchesRepository, LeadImportDuplicatesRepository } from './lead-capture.repository';
import { LeadIntakeService } from './lead-intake.service';
import { DedupeIndex } from './lib/dedupe';
import type { MappedLeadInput } from './lib/import-parse';
import { mapRow, MAX_IMPORT_ROWS, parseSpreadsheet, suggestMapping } from './lib/import-parse';
import type { LeadRow } from './leads.repository';
import { LeadActivitiesRepository, LeadsRepository } from './leads.repository';

export interface UploadedSheet {
  originalname: string;
  buffer: Buffer;
  size: number;
}

const ALLOWED = /\.(csv|xlsx|xls|xlsm)$/i;
const MAX_BYTES = 5 * 1024 * 1024;

/** Pure: which empty fields of `existing` the import row can fill (merge never overwrites). */
export function mergePatch(existing: LeadRow, row: MappedLeadInput): Prisma.LeadUncheckedUpdateInput {
  const patch: Prisma.LeadUncheckedUpdateInput = {};
  const fill = ['email', 'phone', 'whatsappNumber', 'companyName', 'designation', 'website', 'industry', 'city', 'state'] as const;
  for (const f of fill) if (!existing[f] && row[f]) patch[f] = row[f];
  if (!existing.estimatedValue && row.estimatedValue) patch.estimatedValue = new Prisma.Decimal(row.estimatedValue);
  const services = [...new Set<ServiceType>([...existing.serviceInterest, ...row.serviceInterest])];
  if (services.length !== existing.serviceInterest.length) patch.serviceInterest = services;
  return patch;
}

/**
 * CSV/XLSX lead import: preview -> import (non-duplicates are created immediately, duplicates are
 * parked in lead_import_duplicates) -> resolve (keep = create anyway, skip, merge = fill blanks on
 * the matched lead).
 */
@Injectable()
export class LeadImportService {
  constructor(
    private readonly batches: LeadImportBatchesRepository,
    private readonly duplicates: LeadImportDuplicatesRepository,
    private readonly leads: LeadsRepository,
    private readonly activities: LeadActivitiesRepository,
    private readonly users: UsersRepository,
    private readonly intake: LeadIntakeService,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  preview(file: UploadedSheet | undefined): LeadImportPreview {
    const { headers, rows } = this.parse(file);
    return { fileName: file!.originalname, headers, rows: rows.slice(0, 10), totalRows: rows.length, suggestedMapping: suggestMapping(headers) };
  }

  async import(user: RequestUser, file: UploadedSheet | undefined, dto: ImportLeadsDto): Promise<LeadImportResult> {
    const orgId = user.organizationId;
    const { headers, rows } = this.parse(file);
    const mapping = dto.mapping ? parseMapping(dto.mapping, headers) : suggestMapping(headers);
    if (!mapping.name && !mapping.email && !mapping.companyName) {
      throw new BadRequestException({ message: 'Map at least one of name, email or companyName', details: { field: 'mapping', headers } });
    }
    if (dto.ownerId && !(await this.users.isAssignableStaff(orgId, dto.ownerId))) {
      throw new BadRequestException({ message: 'ownerId must be an active staff user', details: { field: 'ownerId' } });
    }
    // Own-only (sales) importers keep what they import, otherwise auto-assign decides.
    const ownerId = dto.ownerId ?? (isOwnOnly(user, 'leads') ? user.id : undefined);

    const batch = await this.batches.create(orgId, { createdById: user.id, fileName: file!.originalname.slice(0, 255), totalRows: rows.length, mapping: mapping as Prisma.InputJsonObject });
    const index = new DedupeIndex(await this.duplicates.dedupeCandidates(orgId));
    const errors: { row: number; message: string }[] = [];
    let imported = 0;
    let duplicateCount = 0;

    for (const [i, raw] of rows.entries()) {
      const rowNumber = i + 2; // 1-based, after the header row
      const mapped = mapRow(raw, mapping, { source: dto.source });
      if ('error' in mapped) {
        errors.push({ row: rowNumber, message: mapped.error });
        continue;
      }
      const match = index.find(mapped.data);
      if (match) {
        await this.duplicates.create(orgId, {
          batchId: batch.id,
          rowNumber,
          data: mapped.data as unknown as Prisma.InputJsonObject,
          matchedLeadId: match.leadId.startsWith('row:') ? null : match.leadId,
          matchReason: match.reason,
          similarity: match.similarity,
        });
        duplicateCount++;
        continue;
      }
      try {
        const lead = await this.intake.create(orgId, mapped.data, {
          actor: user,
          activityType: 'note',
          activityTitle: `Imported from ${batch.fileName}`,
          metadata: { importBatchId: batch.id, row: rowNumber },
          ownerId,
          notify: false,
        });
        index.add(lead);
        imported++;
      } catch (e) {
        errors.push({ row: rowNumber, message: (e as Error).message.slice(0, 300) });
      }
    }

    await this.batches.update(orgId, batch.id, {
      importedCount: imported,
      duplicateCount,
      errorCount: errors.length,
      errors: errors as unknown as Prisma.InputJsonArray,
      status: duplicateCount > 0 ? 'pending_review' : 'completed',
      completedAt: duplicateCount > 0 ? null : new Date(),
    });
    await this.audit.record({ actor: user, action: 'lead.import', entityType: null, entityId: batch.id, after: { fileName: batch.fileName, imported, duplicateCount, errors: errors.length } });
    return this.result(user, batch.id);
  }

  async result(user: RequestUser, batchId: string): Promise<LeadImportResult> {
    const batch = await this.batches.findOneOrFail(user.organizationId, batchId);
    const dups = await this.duplicates.findMany(user.organizationId, { where: { batchId }, orderBy: { rowNumber: 'asc' } });
    return toImportResult(batch, dups);
  }

  async resolve(user: RequestUser, batchId: string, dto: ResolveImportDto): Promise<LeadImportResult> {
    const orgId = user.organizationId;
    const batch = await this.batches.findOneOrFail(orgId, batchId);
    const pending = await this.duplicates.findMany(orgId, { where: { batchId, resolution: 'pending' }, orderBy: { rowNumber: 'asc' } });
    const decisions = new Map((dto.decisions ?? []).map((d) => [d.duplicateId, d.action]));
    for (const id of decisions.keys()) {
      if (!pending.some((p) => p.id === id)) throw new BadRequestException({ message: 'Unknown or already resolved duplicate', details: { duplicateId: id } });
    }
    const ownOnly = isOwnOnly(user, 'leads');
    let imported = 0;
    let merged = 0;
    let skipped = 0;

    for (const dup of pending) {
      const action: DuplicateResolutionChoice | undefined = decisions.get(dup.id) ?? dto.defaultAction;
      if (!action) continue;
      const data = jsonObject(dup.data) as unknown as MappedLeadInput;
      let resultLeadId: string | null = null;
      if (action === 'keep') {
        const lead = await this.intake.create(orgId, data, {
          actor: user,
          activityType: 'note',
          activityTitle: `Imported from ${batch.fileName} (kept despite duplicate)`,
          metadata: { importBatchId: batch.id, row: dup.rowNumber },
          ownerId: ownOnly ? user.id : undefined,
          notify: false,
        });
        resultLeadId = lead.id;
        imported++;
      } else if (action === 'merge') {
        if (!dup.matchedLeadId || dup.matchedLead?.deletedAt) throw new BadRequestException({ message: 'Matched lead no longer exists; choose keep or skip', details: { duplicateId: dup.id } });
        await this.tx.run(async (db) => {
          const existing = await this.leads.findOneOrFail(orgId, dup.matchedLeadId!, db, ownOnly ? { ownerId: user.id } : undefined).catch(() => {
            throw new ForbiddenException({ message: 'You can only merge into leads you own', details: { duplicateId: dup.id } });
          });
          const patch = mergePatch(existing, data);
          const after = Object.keys(patch).length ? await this.leads.update(orgId, existing.id, patch, db) : existing;
          await this.activities.create(
            orgId,
            { leadId: existing.id, userId: user.id, type: 'note', title: `Merged from import ${batch.fileName}`, description: data.notes, metadata: { importBatchId: batch.id, row: dup.rowNumber, fields: Object.keys(patch) } },
            db,
          );
          await this.audit.record({ actor: user, action: 'merge', entityType: 'lead', entityId: existing.id, before: existing, after }, db);
        });
        resultLeadId = dup.matchedLeadId;
        merged++;
      } else {
        skipped++;
      }
      await this.duplicates.update(orgId, dup.id, { resolution: action, resolvedAt: new Date(), resultLeadId });
    }

    const stillPending = await this.duplicates.count(orgId, { batchId, resolution: 'pending' });
    await this.batches.update(orgId, batchId, {
      importedCount: { increment: imported },
      mergedCount: { increment: merged },
      skippedCount: { increment: skipped },
      ...(stillPending === 0 ? { status: 'completed', completedAt: new Date() } : {}),
    });
    return this.result(user, batchId);
  }

  private parse(file: UploadedSheet | undefined) {
    if (!file) throw new BadRequestException({ message: 'file is required (multipart field "file")', details: { field: 'file' } });
    if (!ALLOWED.test(file.originalname)) throw new BadRequestException({ message: 'Only .csv, .xlsx and .xls files are supported', details: { field: 'file' } });
    if (file.size > MAX_BYTES) throw new PayloadTooLargeException('Import files are limited to 5 MB');
    let sheet;
    try {
      sheet = parseSpreadsheet(file.buffer, file.originalname);
    } catch (e) {
      throw new BadRequestException({ message: `Could not read the file: ${(e as Error).message}`, details: { field: 'file' } });
    }
    if (!sheet.headers.length) throw new BadRequestException({ message: 'The file has no header row', details: { field: 'file' } });
    if (sheet.rows.length > MAX_IMPORT_ROWS) throw new PayloadTooLargeException(`Import files are limited to ${MAX_IMPORT_ROWS} rows`);
    return sheet;
  }
}

/** Pure: validates a JSON mapping string against known fields and the file's headers. */
export function parseMapping(json: string, headers: string[]): ImportMapping {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new BadRequestException({ message: 'mapping must be a JSON object', details: { field: 'mapping' } });
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new BadRequestException({ message: 'mapping must be a JSON object', details: { field: 'mapping' } });
  const out: ImportMapping = {};
  for (const [field, col] of Object.entries(raw as Record<string, unknown>)) {
    if (col === null || col === '' || col === undefined) continue;
    if (!(LEAD_IMPORT_FIELDS as readonly string[]).includes(field)) throw new BadRequestException({ message: `Unknown lead field "${field}"`, details: { field: 'mapping' } });
    if (typeof col !== 'string' || !headers.includes(col)) throw new BadRequestException({ message: `Column "${String(col)}" is not in the file`, details: { field: 'mapping' } });
    out[field as keyof ImportMapping] = col;
  }
  return out;
}

export function toImportResult(batch: ImportBatchRow, dups: ImportDuplicateRow[]): LeadImportResult {
  return {
    batchId: batch.id,
    status: batch.status,
    totalRows: batch.totalRows,
    imported: batch.importedCount,
    merged: batch.mergedCount,
    skipped: batch.skippedCount,
    duplicates: dups.map((d) => ({
      id: d.id,
      row: d.rowNumber,
      data: jsonObject(d.data),
      matchedLeadId: d.matchedLeadId,
      matchedLead: d.matchedLead && !d.matchedLead.deletedAt ? { id: d.matchedLead.id, name: d.matchedLead.name, email: d.matchedLead.email, phone: d.matchedLead.phone, companyName: d.matchedLead.companyName } : null,
      matchReason: d.matchReason,
      similarity: d.similarity,
      resolution: d.resolution,
    })),
    errors: Array.isArray(batch.errors) ? (batch.errors as { row: number; message: string }[]) : [],
  };
}
