import type { ApiError, AuthTokens } from '@logisaar/shared-types';
import { useAuthStore } from '@/stores/auth';

export const API_URL: string = (import.meta.env.VITE_API_URL ?? '/api/v1').replace(/\/+$/, '');

/** Normalised error thrown for every failed request. */
export class ApiClientError extends Error {
  readonly statusCode: number;
  readonly error: string;
  readonly details?: unknown;
  readonly requestId?: string;

  constructor(init: { statusCode: number; message: string; error?: string; details?: unknown; requestId?: string }) {
    super(init.message);
    this.name = 'ApiClientError';
    this.statusCode = init.statusCode;
    this.error = init.error ?? 'Error';
    this.details = init.details;
    this.requestId = init.requestId;
  }

  /** Field-level messages keyed by field name (class-validator style details). */
  get fieldErrors(): Record<string, string> {
    const out: Record<string, string> = {};
    const d = this.details;
    if (Array.isArray(d)) {
      for (const item of d) {
        if (item && typeof item === 'object' && 'field' in item && 'message' in item) {
          out[String((item as { field: unknown }).field)] = String((item as { message: unknown }).message);
        }
      }
    } else if (d && typeof d === 'object') {
      for (const [k, v] of Object.entries(d as Record<string, unknown>)) {
        out[k] = Array.isArray(v) ? v.join(', ') : String(v);
      }
    }
    return out;
  }
}

export function getErrorMessage(err: unknown, fallback = 'Something went wrong'): string {
  if (err instanceof ApiClientError) return err.message;
  if (err instanceof Error) return err.message;
  return fallback;
}

export function normalizeError(status: number, body: unknown): ApiClientError {
  const b = (body && typeof body === 'object' ? body : {}) as Partial<ApiError>;
  const message = Array.isArray(b.message) ? b.message.join('; ') : b.message;
  return new ApiClientError({
    statusCode: b.statusCode ?? status,
    message: message || (status === 0 ? 'Network error. Check your connection.' : `Request failed (${status})`),
    error: b.error,
    details: b.details,
    requestId: b.requestId,
  });
}

type Query = Record<string, string | number | boolean | null | undefined | (string | number)[]>;

export interface RequestOptions {
  params?: Query;
  body?: unknown;
  formData?: FormData;
  /** Skip attaching the Authorization header and the 401 refresh flow. */
  skipAuth?: boolean;
  signal?: AbortSignal;
}

export function buildQueryString(params?: Query): string {
  if (!params) return '';
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)) continue;
    if (Array.isArray(v)) sp.set(k, v.join(','));
    else sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

let refreshPromise: Promise<string | null> | null = null;

/**
 * Single-flight refresh: concurrent 401s share one POST /auth/refresh.
 * Resolves to the new access token, or null when the session is dead (in which case the user is logged out).
 */
export function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  const { refreshToken, setTokens, logout } = useAuthStore.getState();
  if (!refreshToken) return Promise.resolve(null);

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) throw new Error(`refresh failed ${res.status}`);
      const tokens = (await res.json()) as AuthTokens;
      setTokens({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken });
      return tokens.accessToken;
    } catch {
      logout();
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

async function doFetch(method: string, path: string, opts: RequestOptions, token: string | null): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  let body: BodyInit | undefined;
  if (opts.formData) body = opts.formData;
  else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  if (token && !opts.skipAuth) headers.Authorization = `Bearer ${token}`;
  try {
    return await fetch(`${API_URL}${path}${buildQueryString(opts.params)}`, {
      method,
      headers,
      body,
      signal: opts.signal,
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw normalizeError(0, null);
  }
}

async function parse(res: Response): Promise<unknown> {
  if (res.status === 204) return undefined;
  const text = await res.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export async function request<T>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
  let res = await doFetch(method, path, opts, useAuthStore.getState().accessToken);

  if (res.status === 401 && !opts.skipAuth) {
    const newToken = await refreshAccessToken();
    if (newToken) res = await doFetch(method, path, opts, newToken);
  }

  const data = await parse(res);
  if (!res.ok) throw normalizeError(res.status, data);
  return data as T;
}

export const api = {
  get: <T>(path: string, params?: Query, signal?: AbortSignal) => request<T>('GET', path, { params, signal }),
  post: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('POST', path, { ...opts, body }),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, { body }),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, { body }),
  delete: <T = void>(path: string) => request<T>('DELETE', path),
  upload: <T>(path: string, formData: FormData) => request<T>('POST', path, { formData }),
};

/** Test helper: reset module-level refresh state. */
export function __resetRefreshState() {
  refreshPromise = null;
}
