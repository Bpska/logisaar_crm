import { createHmac, timingSafeEqual } from 'node:crypto';

/** 1x1 transparent PNG served by the open-tracking pixel. */
export const TRANSPARENT_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

export interface UnsubscribePayload {
  orgId: string;
  email: string;
}

function sign(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

/** Stateless, HMAC-signed one-click unsubscribe token: `base64url(orgId:email).signature`. No DB lookup needed to verify. */
export function buildUnsubscribeToken(payload: UnsubscribePayload, secret: string): string {
  const body = Buffer.from(`${payload.orgId}:${payload.email.toLowerCase()}`, 'utf8').toString('base64url');
  return `${body}.${sign(body, secret)}`;
}

/** Returns the decoded (orgId, email) when the token's signature is valid, otherwise null. */
export function verifyUnsubscribeToken(token: string, secret: string): UnsubscribePayload | null {
  const [body, signature] = token.split('.');
  if (!body || !signature) return null;
  const expected = sign(body, secret);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const decoded = Buffer.from(body, 'base64url').toString('utf8');
    const idx = decoded.indexOf(':');
    if (idx === -1) return null;
    return { orgId: decoded.slice(0, idx), email: decoded.slice(idx + 1) };
  } catch {
    return null;
  }
}

/** Appends a tracking pixel just before `</body>` (or at the end when there is none). */
export function injectTrackingPixel(html: string, pixelUrl: string): string {
  const img = `<img src="${pixelUrl}" width="1" height="1" alt="" style="display:none" />`;
  return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, `${img}</body>`) : `${html}${img}`;
}

/** http(s)-only check, used before redirecting a tracked click (no open-redirect to arbitrary schemes). */
export function isSafeRedirectUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/** Rewrites every `href="http(s)://..."` to the click-tracking redirect, skipping `mailto:`/`tel:`/anchors/the unsubscribe link itself. */
export function rewriteLinksForClickTracking(html: string, buildTrackingUrl: (targetUrl: string) => string): string {
  return html.replace(/href="([^"]+)"/gi, (match, href: string) => {
    if (!isSafeRedirectUrl(href) || href.includes('/public/unsubscribe')) return match;
    return `href="${buildTrackingUrl(href)}"`;
  });
}

/** Appends a standard unsubscribe footer. The link is never click-tracked. */
export function appendUnsubscribeFooter(html: string, unsubscribeUrl: string): string {
  const footer = `<p style="font-size:12px;color:#888;margin-top:24px">If you no longer wish to receive these emails, <a href="${unsubscribeUrl}">unsubscribe</a>.</p>`;
  return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, `${footer}</body>`) : `${html}${footer}`;
}
