import type { Readable } from 'node:stream';

export interface StoredObjectRef {
  bucket: string;
  storageKey: string;
}

export interface SignedUrlOptions {
  /** Shown to the user when the link is opened. */
  fileName: string;
  contentType: string;
  expiresInSeconds: number;
}

/** A place bytes live in. Implementations: local disk, S3-compatible (S3 / MinIO). */
export interface StorageDriver {
  readonly name: 'local' | 's3';
  /** Bucket name recorded in `files.bucket` (`local` for the disk driver). */
  readonly bucket: string;
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  /** Streams the object; throws NotFoundException when missing. */
  open(key: string): Promise<Readable>;
  remove(key: string): Promise<void>;
  /** A directly fetchable link, or null when the driver cannot sign (local disk). */
  presign(key: string, options: SignedUrlOptions): Promise<string | null>;
}
