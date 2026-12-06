import {
  appendUnsubscribeFooter,
  buildUnsubscribeToken,
  injectTrackingPixel,
  isSafeRedirectUrl,
  rewriteLinksForClickTracking,
  verifyUnsubscribeToken,
} from './tracking';

const SECRET = 'test-secret';

describe('buildUnsubscribeToken / verifyUnsubscribeToken', () => {
  it('round-trips orgId and email (lowercased)', () => {
    const token = buildUnsubscribeToken({ orgId: 'org-1', email: 'Foo@Bar.com' }, SECRET);
    expect(verifyUnsubscribeToken(token, SECRET)).toEqual({ orgId: 'org-1', email: 'foo@bar.com' });
  });

  it('rejects a tampered body', () => {
    const token = buildUnsubscribeToken({ orgId: 'org-1', email: 'a@b.com' }, SECRET);
    const [body, sig] = token.split('.');
    const tampered = `${Buffer.from('org-2:a@b.com').toString('base64url')}.${sig}`;
    void body;
    expect(verifyUnsubscribeToken(tampered, SECRET)).toBeNull();
  });

  it('rejects the wrong secret', () => {
    const token = buildUnsubscribeToken({ orgId: 'org-1', email: 'a@b.com' }, SECRET);
    expect(verifyUnsubscribeToken(token, 'wrong-secret')).toBeNull();
  });

  it('rejects a malformed token instead of throwing', () => {
    expect(verifyUnsubscribeToken('not-a-token', SECRET)).toBeNull();
    expect(verifyUnsubscribeToken('', SECRET)).toBeNull();
    expect(verifyUnsubscribeToken('onlyonepart', SECRET)).toBeNull();
  });

  it('rejects a signature of mismatched length', () => {
    const token = buildUnsubscribeToken({ orgId: 'org-1', email: 'a@b.com' }, SECRET);
    const [body] = token.split('.');
    expect(verifyUnsubscribeToken(`${body}.short`, SECRET)).toBeNull();
  });
});

describe('isSafeRedirectUrl', () => {
  it('accepts http/https URLs', () => {
    expect(isSafeRedirectUrl('https://example.com/page')).toBe(true);
    expect(isSafeRedirectUrl('http://example.com')).toBe(true);
  });

  it('rejects other schemes and unparsable strings (open-redirect protection)', () => {
    expect(isSafeRedirectUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeRedirectUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeRedirectUrl('ftp://example.com')).toBe(false);
    expect(isSafeRedirectUrl('not a url')).toBe(false);
    expect(isSafeRedirectUrl('')).toBe(false);
  });
});

describe('injectTrackingPixel', () => {
  it('inserts the pixel before </body>', () => {
    const out = injectTrackingPixel('<html><body>hi</body></html>', 'https://x/pixel.png');
    expect(out).toBe('<html><body>hi<img src="https://x/pixel.png" width="1" height="1" alt="" style="display:none" /></body></html>');
  });

  it('appends at the end when there is no </body>', () => {
    const out = injectTrackingPixel('<p>hi</p>', 'https://x/pixel.png');
    expect(out).toBe('<p>hi</p><img src="https://x/pixel.png" width="1" height="1" alt="" style="display:none" />');
  });
});

describe('rewriteLinksForClickTracking', () => {
  const build = (url: string) => `https://track/e/m1/click?url=${encodeURIComponent(url)}`;

  it('rewrites http(s) links', () => {
    const out = rewriteLinksForClickTracking('<a href="https://example.com/a">a</a>', build);
    expect(out).toBe(`<a href="${build('https://example.com/a')}">a</a>`);
  });

  it('skips mailto/tel links and unsafe schemes', () => {
    const html = '<a href="mailto:a@b.com">mail</a><a href="tel:+1234">call</a><a href="javascript:alert(1)">bad</a>';
    expect(rewriteLinksForClickTracking(html, build)).toBe(html);
  });

  it('skips the unsubscribe link itself', () => {
    const html = '<a href="https://app/public/unsubscribe/tok123">unsubscribe</a>';
    expect(rewriteLinksForClickTracking(html, build)).toBe(html);
  });

  it('rewrites multiple links independently', () => {
    const html = '<a href="https://a.com">a</a><a href="https://b.com">b</a>';
    const out = rewriteLinksForClickTracking(html, build);
    expect(out).toBe(`<a href="${build('https://a.com')}">a</a><a href="${build('https://b.com')}">b</a>`);
  });
});

describe('appendUnsubscribeFooter', () => {
  it('appends the footer before </body>', () => {
    const out = appendUnsubscribeFooter('<html><body>hi</body></html>', 'https://x/unsub/tok');
    expect(out).toContain('href="https://x/unsub/tok"');
    expect(out).toContain('</body></html>');
    expect(out.indexOf('unsubscribe')).toBeLessThan(out.indexOf('</body>'));
  });

  it('appends at the end when there is no </body>', () => {
    const out = appendUnsubscribeFooter('<p>hi</p>', 'https://x/unsub/tok');
    expect(out.startsWith('<p>hi</p>')).toBe(true);
    expect(out).toContain('href="https://x/unsub/tok"');
  });
});
