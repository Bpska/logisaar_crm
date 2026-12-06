import { extname } from 'node:path';

/** MIME types accepted for upload (documents, images, brand assets, archives, media). */
export const ALLOWED_MIME_TYPES: ReadonlySet<string> = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/avif',
  'image/svg+xml',
  'image/x-icon',
  'image/vnd.microsoft.icon',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.text',
  'application/vnd.oasis.opendocument.spreadsheet',
  'application/vnd.oasis.opendocument.presentation',
  'text/plain',
  'text/csv',
  'text/markdown',
  'application/json',
  'application/zip',
  'application/x-zip-compressed',
  'font/ttf',
  'font/otf',
  'font/woff',
  'font/woff2',
  'application/font-woff',
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'audio/mpeg',
  'audio/wav',
]);

/** Extensions that are never stored, whatever MIME type the client claims. */
export const BLOCKED_EXTENSIONS: ReadonlySet<string> = new Set([
  '.exe', '.dll', '.bat', '.cmd', '.com', '.msi', '.scr', '.sh', '.bash', '.ps1', '.vbs', '.js', '.mjs', '.jar',
  '.html', '.htm', '.xhtml', '.php', '.phtml', '.asp', '.aspx', '.jsp', '.cgi', '.apk', '.app',
]);

export function isAllowedMime(mime: string): boolean {
  return ALLOWED_MIME_TYPES.has(mime.toLowerCase().split(';')[0]?.trim() ?? '');
}

export function isBlockedExtension(fileName: string): boolean {
  return BLOCKED_EXTENSIONS.has(extname(fileName).toLowerCase());
}

/** Safe display name: no path parts, no control characters, bounded length. */
export function sanitizeFileName(raw: string): string {
  const base = (raw.split(/[\\/]/).pop() ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  const cleaned = base.replace(/^\.+/, '');
  if (!cleaned) return 'file';
  if (cleaned.length <= 200) return cleaned;
  const ext = extname(cleaned).slice(0, 20);
  return cleaned.slice(0, 200 - ext.length) + ext;
}

/** Safe extension for the stored key (alphanumerics only, max 10 chars). */
export function storedExtension(fileName: string): string {
  const ext = extname(fileName).toLowerCase().replace(/[^a-z0-9.]/g, '');
  return ext.length > 1 && ext.length <= 11 ? ext : '';
}

const SIGNATURES: Record<string, readonly number[][]> = {
  'image/png': [[0x89, 0x50, 0x4e, 0x47]],
  'image/jpeg': [[0xff, 0xd8, 0xff]],
  'image/gif': [[0x47, 0x49, 0x46, 0x38]],
  'application/pdf': [[0x25, 0x50, 0x44, 0x46]],
  'application/zip': [[0x50, 0x4b]],
  'application/x-zip-compressed': [[0x50, 0x4b]],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': [[0x50, 0x4b]],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': [[0x50, 0x4b]],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': [[0x50, 0x4b]],
};

/** True when the claimed MIME has a known magic number and the bytes do not match it. */
export function contentMismatchesMime(mime: string, head: Buffer): boolean {
  const signatures = SIGNATURES[mime.toLowerCase()];
  if (!signatures) return false;
  return !signatures.some((sig) => sig.every((byte, i) => head[i] === byte));
}
