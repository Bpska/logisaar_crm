import { contentMismatchesMime, isAllowedMime, isBlockedExtension, sanitizeFileName, storedExtension } from './files.validation';

describe('file validation', () => {
  it('allows documents, images and brand assets, rejects executables and html', () => {
    for (const mime of ['application/pdf', 'image/png', 'image/svg+xml', 'font/woff2', 'text/csv; charset=utf-8']) expect(isAllowedMime(mime)).toBe(true);
    for (const mime of ['application/x-msdownload', 'text/html', 'application/javascript', '']) expect(isAllowedMime(mime)).toBe(false);
  });

  it('blocks dangerous extensions whatever the MIME type says', () => {
    expect(isBlockedExtension('setup.EXE')).toBe(true);
    expect(isBlockedExtension('index.html')).toBe(true);
    expect(isBlockedExtension('logo.svg')).toBe(false);
  });

  it('sanitizes names: no paths, no control characters, bounded length', () => {
    expect(sanitizeFileName('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFileName('C:\\Users\\me\\brand guide.pdf')).toBe('brand guide.pdf');
    expect(sanitizeFileName('  \u0000\u0007.hidden ')).toBe('hidden');
    expect(sanitizeFileName('')).toBe('file');
    const long = sanitizeFileName(`${'a'.repeat(400)}.pdf`);
    expect(long.length).toBeLessThanOrEqual(200);
    expect(long.endsWith('.pdf')).toBe(true);
  });

  it('keeps only a safe extension for the storage key', () => {
    expect(storedExtension('Logo.PNG')).toBe('.png');
    expect(storedExtension('weird.p/n:g')).toBe('');
    expect(storedExtension('noext')).toBe('');
  });

  it('detects content that contradicts the declared type', () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]);
    const pdf = Buffer.from('%PDF-1.7');
    expect(contentMismatchesMime('image/png', png)).toBe(false);
    expect(contentMismatchesMime('image/png', pdf)).toBe(true);
    expect(contentMismatchesMime('application/pdf', pdf)).toBe(false);
    expect(contentMismatchesMime('text/plain', pdf)).toBe(false); // no signature known: not judged
  });
});
