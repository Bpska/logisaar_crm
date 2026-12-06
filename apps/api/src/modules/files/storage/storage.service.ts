import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Readable } from 'node:stream';
import { LocalStorageDriver } from './local.driver';
import { S3StorageDriver } from './s3.driver';
import type { StorageDriver, StoredObjectRef } from './storage.types';

export interface DownloadableFile extends StoredObjectRef {
  id: string;
  organizationId: string;
  originalName: string;
  mimeType: string;
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/**
 * Object storage facade (exported for other modules: portal, comms attachments, ...).
 * Driver: S3-compatible when `S3_ENDPOINT` is set (or `STORAGE_DRIVER=s3`), otherwise
 * local disk under `UPLOAD_DIR` (default `uploads`, i.e. apps/api/uploads).
 *
 * `downloadUrl()` is directly fetchable without an Authorization header: a presigned URL
 * for S3, or an HMAC-signed, expiring `/files/:id/content` link for the disk driver.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly driver: StorageDriver;
  private readonly secret: string;
  private readonly publicApiUrl: string;
  readonly maxFileBytes: number;
  readonly urlTtlSeconds: number;

  constructor(config: ConfigService) {
    const endpoint = str(config.get('S3_ENDPOINT'));
    const forced = str(config.get('STORAGE_DRIVER')).toLowerCase();
    const useS3 = forced === 's3' || (forced !== 'local' && endpoint !== '');
    this.driver = useS3
      ? new S3StorageDriver({
          endpoint: endpoint || undefined,
          region: str(config.get('S3_REGION')) || 'us-east-1',
          bucket: str(config.get('S3_BUCKET')) || 'logisaar-crm',
          accessKeyId: str(config.get('S3_ACCESS_KEY')) || undefined,
          secretAccessKey: str(config.get('S3_SECRET_KEY')) || undefined,
          forcePathStyle: str(config.get('S3_FORCE_PATH_STYLE')) ? str(config.get('S3_FORCE_PATH_STYLE')) === 'true' : endpoint !== '',
        })
      : new LocalStorageDriver(str(config.get('UPLOAD_DIR')) || 'uploads');
    this.secret = str(config.get('JWT_ACCESS_SECRET'));
    this.publicApiUrl = (str(config.get('API_PUBLIC_URL')) || `http://localhost:${str(config.get('API_PORT')) || '4000'}`).replace(/\/+$/, '');
    this.maxFileBytes = Math.max(1, Number(config.get('FILE_MAX_SIZE_MB') ?? 25)) * 1024 * 1024;
    this.urlTtlSeconds = Math.max(30, Number(config.get('FILE_URL_TTL_SECONDS') ?? 900));
    this.logger.log(`Storage driver: ${this.driver.name}`);
  }

  get driverName(): 'local' | 's3' {
    return this.driver.name;
  }

  get bucket(): string {
    return this.driver.bucket;
  }

  put(key: string, body: Buffer, contentType: string): Promise<void> {
    return this.driver.put(key, body, contentType);
  }

  open(ref: StoredObjectRef): Promise<Readable> {
    return this.driver.open(ref.storageKey);
  }

  remove(ref: StoredObjectRef): Promise<void> {
    return this.driver.remove(ref.storageKey);
  }

  async downloadUrl(file: DownloadableFile, now: number = Date.now()): Promise<string> {
    const presigned = await this.driver.presign(file.storageKey, {
      fileName: file.originalName,
      contentType: file.mimeType,
      expiresInSeconds: this.urlTtlSeconds,
    });
    if (presigned) return presigned;
    const expires = Math.floor(now / 1000) + this.urlTtlSeconds;
    const query = new URLSearchParams({ org: file.organizationId, expires: String(expires), sig: this.sign(file.organizationId, file.id, expires) });
    return `${this.publicApiUrl}/api/v1/files/${file.id}/content?${query.toString()}`;
  }

  /** Verifies a link produced by `downloadUrl()` for the disk driver. */
  verifySignature(orgId: string, fileId: string, expires: number, sig: string, now: number = Date.now()): boolean {
    if (!Number.isFinite(expires) || expires * 1000 < now) return false;
    const expected = Buffer.from(this.sign(orgId, fileId, expires));
    const given = Buffer.from(sig);
    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  private sign(orgId: string, fileId: string, expires: number): string {
    return createHmac('sha256', this.secret).update(`file-download:${orgId}:${fileId}:${expires}`).digest('hex');
  }
}
