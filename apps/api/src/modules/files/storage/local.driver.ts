import { NotFoundException } from '@nestjs/common';
import { createReadStream } from 'node:fs';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import type { Readable } from 'node:stream';
import type { SignedUrlOptions, StorageDriver } from './storage.types';

/** Disk driver used when no S3 endpoint is configured (development, tests). */
export class LocalStorageDriver implements StorageDriver {
  readonly name = 'local' as const;
  readonly bucket = 'local';
  private readonly root: string;

  constructor(rootDir: string) {
    this.root = resolve(rootDir);
  }

  /** Resolves a key inside the root; anything escaping it is refused. */
  private pathFor(key: string): string {
    const full = resolve(this.root, key);
    if (full !== this.root && !full.startsWith(this.root + sep)) throw new NotFoundException('Invalid storage key');
    return full;
  }

  async put(key: string, body: Buffer): Promise<void> {
    const target = this.pathFor(key);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, body);
  }

  async open(key: string): Promise<Readable> {
    const target = this.pathFor(key);
    try {
      await stat(target);
    } catch {
      throw new NotFoundException({ message: 'File content not found' });
    }
    return createReadStream(target);
  }

  async remove(key: string): Promise<void> {
    await rm(this.pathFor(key), { force: true });
  }

  presign(_key: string, _options: SignedUrlOptions): Promise<string | null> {
    return Promise.resolve(null);
  }
}
