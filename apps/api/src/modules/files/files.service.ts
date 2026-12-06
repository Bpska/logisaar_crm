import { BadRequestException, ForbiddenException, Injectable, NotFoundException, PayloadTooLargeException, UnsupportedMediaTypeException } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import type { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { ProjectsRepository } from '../projects/projects.repository';
import type { FileResponseDto, ListFilesQueryDto, UploadFileDto } from './dto/file.dto';
import { contentMismatchesMime, isAllowedMime, isBlockedExtension, sanitizeFileName, storedExtension } from './files.validation';
import { toFileDto } from './files.mapper';
import type { FileRow } from './files.repository';
import { FILE_SEARCH_FIELDS, FILE_SORTABLE, FilesRepository } from './files.repository';
import { StorageService } from './storage/storage.service';

/** The part of a Multer memory-storage file this service needs. */
export interface UploadedFileLike {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export function buildFileFilters(query: ListFilesQueryDto): Prisma.FileWhereInput {
  const and: Prisma.FileWhereInput[] = [];
  const search = buildSearchWhere(query.q, FILE_SEARCH_FIELDS);
  if (search) and.push(search);
  if (query.entityType) and.push({ entityType: query.entityType });
  if (query.entityId) and.push({ entityId: query.entityId });
  if (query.folder) and.push({ folder: query.folder });
  if (query.uploadedById) and.push({ uploadedById: query.uploadedById });
  if (query.isClientVisible !== undefined) and.push({ isClientVisible: query.isClientVisible });
  return and.length ? { AND: and } : {};
}

@Injectable()
export class FilesService {
  constructor(
    private readonly files: FilesRepository,
    private readonly projects: ProjectsRepository,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  // ----- Queries -----------------------------------------------------------

  async list(user: RequestUser, query: ListFilesQueryDto): Promise<PaginatedResponse<FileResponseDto>> {
    const portal = await this.portalScope(user);
    const filters = buildFileFilters(query);
    const { rows, total } = await this.files.findPage(user.organizationId, {
      where: portal ? { AND: [filters, portal] } : filters,
      ...buildListArgs(query, { sortable: FILE_SORTABLE, defaultSort: '-createdAt' }),
    });
    return paginate(await this.toDtos(rows), total, query);
  }

  async get(user: RequestUser, id: string): Promise<FileResponseDto> {
    const row = await this.loadVisible(user, id);
    return (await this.toDtos([row]))[0] as FileResponseDto;
  }

  /** Authenticated download: streams the bytes (works for both drivers). */
  async download(user: RequestUser, id: string): Promise<{ file: FileRow; stream: Readable }> {
    const file = await this.loadVisible(user, id);
    return { file, stream: await this.storage.open(file) };
  }

  /** Public, signature-protected download used by `FileResponseDto.url` for the disk driver. */
  async contentBySignature(orgId: string, id: string, expires: number, sig: string): Promise<{ file: FileRow; stream: Readable }> {
    if (!this.storage.verifySignature(orgId, id, expires, sig)) throw new ForbiddenException('Invalid or expired download link');
    const file = await this.files.findOneOrFail(orgId, id);
    return { file, stream: await this.storage.open(file) };
  }

  // ----- Commands ----------------------------------------------------------

  async upload(user: RequestUser, upload: UploadedFileLike | undefined, dto: UploadFileDto): Promise<FileResponseDto> {
    const orgId = user.organizationId;
    if (!upload) throw new BadRequestException({ message: 'Multipart field "file" is required', details: { field: 'file' } });
    if (upload.size === 0) throw new BadRequestException({ message: 'File is empty', details: { field: 'file' } });
    if (upload.size > this.storage.maxFileBytes) {
      throw new PayloadTooLargeException({ message: `File exceeds the ${Math.round(this.storage.maxFileBytes / 1024 / 1024)} MB limit` });
    }
    const originalName = sanitizeFileName(upload.originalname);
    const mimeType = upload.mimetype.toLowerCase().split(';')[0]?.trim() ?? '';
    if (!isAllowedMime(mimeType) || isBlockedExtension(originalName)) {
      throw new UnsupportedMediaTypeException({ message: `File type not allowed: ${mimeType || 'unknown'}`, details: { mimeType } });
    }
    if (contentMismatchesMime(mimeType, upload.buffer.subarray(0, 8))) {
      throw new UnsupportedMediaTypeException({ message: 'File content does not match its declared type', details: { mimeType } });
    }

    let isClientVisible = dto.isClientVisible ?? false;
    if (user.isPortalUser) {
      await this.assertPortalMayAttach(user, dto);
      isClientVisible = true;
    }
    if (!(await this.files.entityExists(orgId, dto.entityType, dto.entityId))) {
      throw new BadRequestException({ message: 'entityId not found', details: { field: 'entityId' } });
    }

    const fileName = `${randomUUID()}${storedExtension(originalName)}`;
    const storageKey = `${orgId}/${dto.entityType}/${dto.entityId}/${fileName}`;
    await this.storage.put(storageKey, upload.buffer, mimeType);
    try {
      const row = await this.tx.run(async (db) => {
        const created = await this.files.create(
          orgId,
          {
            entityType: dto.entityType,
            entityId: dto.entityId,
            uploadedById: user.id,
            fileName,
            originalName,
            mimeType,
            sizeBytes: upload.size,
            bucket: this.storage.bucket,
            storageKey,
            checksum: createHash('sha256').update(upload.buffer).digest('hex'),
            isClientVisible,
            folder: dto.folder ?? null,
          },
          db,
        );
        await this.audit.record({ actor: user, action: 'file.create', entityType: null, entityId: created.id, after: created }, db);
        return created;
      });
      return (await this.toDtos([row]))[0] as FileResponseDto;
    } catch (e) {
      await this.storage.remove({ bucket: this.storage.bucket, storageKey }).catch(() => undefined); // no orphaned bytes
      throw e;
    }
  }

  /**
   * Upload with no authenticated user: the no-login onboarding submission form.
   * Always client-visible; `uploadedById` stays null (system/anonymous actor).
   * Caller is responsible for validating the entity (e.g. the onboarding item + its link token).
   */
  async uploadPublic(orgId: string, entityType: Prisma.FileUncheckedCreateInput['entityType'], entityId: string, upload: UploadedFileLike | undefined): Promise<FileResponseDto> {
    if (!upload) throw new BadRequestException({ message: 'Multipart field "file" is required', details: { field: 'file' } });
    if (upload.size === 0) throw new BadRequestException({ message: 'File is empty', details: { field: 'file' } });
    if (upload.size > this.storage.maxFileBytes) {
      throw new PayloadTooLargeException({ message: `File exceeds the ${Math.round(this.storage.maxFileBytes / 1024 / 1024)} MB limit` });
    }
    const originalName = sanitizeFileName(upload.originalname);
    const mimeType = upload.mimetype.toLowerCase().split(';')[0]?.trim() ?? '';
    if (!isAllowedMime(mimeType) || isBlockedExtension(originalName)) {
      throw new UnsupportedMediaTypeException({ message: `File type not allowed: ${mimeType || 'unknown'}`, details: { mimeType } });
    }
    if (contentMismatchesMime(mimeType, upload.buffer.subarray(0, 8))) {
      throw new UnsupportedMediaTypeException({ message: 'File content does not match its declared type', details: { mimeType } });
    }

    const fileName = `${randomUUID()}${storedExtension(originalName)}`;
    const storageKey = `${orgId}/${entityType}/${entityId}/${fileName}`;
    await this.storage.put(storageKey, upload.buffer, mimeType);
    try {
      const row = await this.files.create(orgId, {
        entityType,
        entityId,
        uploadedById: null,
        fileName,
        originalName,
        mimeType,
        sizeBytes: upload.size,
        bucket: this.storage.bucket,
        storageKey,
        checksum: createHash('sha256').update(upload.buffer).digest('hex'),
        isClientVisible: true,
        folder: 'onboarding-submission',
      });
      return (await this.toDtos([row]))[0] as FileResponseDto;
    } catch (e) {
      await this.storage.remove({ bucket: this.storage.bucket, storageKey }).catch(() => undefined);
      throw e;
    }
  }

  /** Soft delete: the row disappears from every query; stored bytes are kept for a purge job. */
  async remove(user: RequestUser, id: string): Promise<void> {
    await this.tx.run(async (db) => {
      const before = await this.files.findOneOrFail(user.organizationId, id, db);
      await this.files.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'file.delete', entityType: null, entityId: id, before }, db);
    });
  }

  // ----- Internals ---------------------------------------------------------

  private async toDtos(rows: FileRow[]): Promise<FileResponseDto[]> {
    return Promise.all(rows.map(async (row) => toFileDto(row, await this.storage.downloadUrl(row))));
  }

  private async loadVisible(user: RequestUser, id: string): Promise<FileRow> {
    const portal = await this.portalScope(user);
    const row = await this.files.findFirst(user.organizationId, portal ? { AND: [{ id }, portal] } : { id });
    if (!row) throw new NotFoundException({ message: 'File not found', details: { id } });
    return row;
  }

  /** Portal users see only client-visible files of their own client (and its visible projects). */
  private async portalScope(user: RequestUser): Promise<Prisma.FileWhereInput | null> {
    if (!user.isPortalUser) return null;
    if (!user.clientId) throw new ForbiddenException('Portal user is not linked to a client');
    const projects = await this.projects.findMany(user.organizationId, { where: { clientId: user.clientId, isClientVisible: true } });
    return {
      isClientVisible: true,
      OR: [
        { entityType: 'client', entityId: user.clientId },
        { entityType: 'project', entityId: { in: projects.map((p) => p.id) } },
      ],
    };
  }

  private async assertPortalMayAttach(user: RequestUser, dto: UploadFileDto): Promise<void> {
    if (!user.clientId) throw new ForbiddenException('Portal user is not linked to a client');
    if (dto.entityType === 'client' && dto.entityId === user.clientId) return;
    if (dto.entityType === 'project') {
      const project = await this.projects.findOne(user.organizationId, dto.entityId);
      if (project && project.clientId === user.clientId && project.isClientVisible) return;
    }
    throw new ForbiddenException('Portal users can only upload to their own client or its projects');
  }
}
