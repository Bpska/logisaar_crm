import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { __resetRefreshState, api, ApiClientError, buildQueryString, normalizeError } from './api';
import { useAuthStore } from '@/stores/auth';

const user = {
  id: 'u1',
  email: 'a@b.co',
  firstName: 'A',
  lastName: 'B',
  organizationId: 'o1',
  role: 'admin' as const,
  permissions: [],
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('api client', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    __resetRefreshState();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    useAuthStore.getState().setSession({ accessToken: 'old-access', refreshToken: 'old-refresh' }, user);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('attaches the bearer token and returns parsed JSON', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { ok: true }));
    const res = await api.get<{ ok: boolean }>('/leads', { page: 1, q: '' });
    expect(res).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/v1/leads?page=1');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer old-access');
  });

  it('refreshes once on 401 and retries the original request with the new token', async () => {
    fetchMock
      .mockResolvedValueOnce(json(401, { statusCode: 401, message: 'Unauthorized' }))
      .mockResolvedValueOnce(json(200, { accessToken: 'new-access', refreshToken: 'new-refresh', expiresIn: 900 }))
      .mockResolvedValueOnce(json(200, { data: [1] }));

    const res = await api.get<{ data: number[] }>('/clients');
    expect(res.data).toEqual([1]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[1]![0]).toBe('/api/v1/auth/refresh');
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body as string)).toEqual({ refreshToken: 'old-refresh' });
    expect((fetchMock.mock.calls[2]![1].headers as Record<string, string>).Authorization).toBe('Bearer new-access');
    expect(useAuthStore.getState().accessToken).toBe('new-access');
    expect(useAuthStore.getState().refreshToken).toBe('new-refresh');
  });

  it('single-flights concurrent refreshes', async () => {
    let refreshCalls = 0;
    fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
      if (url.endsWith('/auth/refresh')) {
        refreshCalls++;
        await new Promise((r) => setTimeout(r, 10));
        return json(200, { accessToken: 'new-access', refreshToken: 'new-refresh', expiresIn: 900 });
      }
      const auth = (init.headers as Record<string, string>).Authorization;
      return auth === 'Bearer new-access' ? json(200, { ok: url }) : json(401, { statusCode: 401, message: 'expired' });
    });

    const results = await Promise.all([api.get('/a'), api.get('/b'), api.get('/c')]);
    expect(results).toHaveLength(3);
    expect(refreshCalls).toBe(1);
  });

  it('logs out and rejects when the refresh fails', async () => {
    fetchMock
      .mockResolvedValueOnce(json(401, { statusCode: 401, message: 'expired' }))
      .mockResolvedValueOnce(json(401, { statusCode: 401, message: 'bad refresh' }));

    await expect(api.get('/leads')).rejects.toMatchObject({ statusCode: 401 });
    expect(useAuthStore.getState().accessToken).toBeNull();
    expect(useAuthStore.getState().user).toBeNull();
  });

  it('does not attempt a refresh for skipAuth requests (login)', async () => {
    fetchMock.mockResolvedValueOnce(json(401, { statusCode: 401, error: 'Unauthorized', message: 'Invalid credentials' }));
    await expect(api.post('/auth/login', { email: 'x', password: 'y' }, { skipAuth: true })).rejects.toThrow('Invalid credentials');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('normalises API errors, array messages and network failures', async () => {
    const e = normalizeError(400, { statusCode: 400, error: 'Bad Request', message: ['a is required', 'b invalid'], requestId: 'r1', details: [{ field: 'a', message: 'required' }] });
    expect(e).toBeInstanceOf(ApiClientError);
    expect(e.message).toBe('a is required; b invalid');
    expect(e.requestId).toBe('r1');
    expect(e.fieldErrors).toEqual({ a: 'required' });

    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(api.get('/x')).rejects.toMatchObject({ statusCode: 0 });
  });

  it('builds query strings dropping empty values and joining arrays', () => {
    expect(buildQueryString({ a: 1, b: '', c: undefined, d: null, e: ['x', 'y'], f: false })).toBe('?a=1&e=x%2Cy&f=false');
    expect(buildQueryString({})).toBe('');
  });
});
