import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '@logisaar/shared-types';
import { useAuthStore } from '@/stores/auth';
import { api } from '@/lib/api';
import type * as apiModule from '@/lib/api';
import { listResource } from '@/lib/list';
import { ApiKeysPanel } from './api-keys-panel';

vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof apiModule>('@/lib/api');
  return { ...actual, api: { ...actual.api, get: vi.fn(), post: vi.fn(), delete: vi.fn() } };
});
vi.mock('@/lib/list', () => ({ listResource: vi.fn() }));

const ADMIN: AuthUser = {
  id: 'u1',
  name: 'Admin',
  email: 'admin@logisaar.in',
  role: 'owner',
  permissions: ['settings:manage'],
} as AuthUser;

function renderPanel() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ApiKeysPanel />
    </QueryClientProvider>,
  );
}

describe('ApiKeysPanel', () => {
  beforeEach(() => {
    useAuthStore.setState({ user: ADMIN, accessToken: 'token' });
    vi.mocked(listResource).mockResolvedValue({ data: [], meta: { page: 1, pageSize: 50, total: 0, totalPages: 0 } });
  });

  afterEach(() => {
    useAuthStore.setState({ user: null, accessToken: null });
    vi.clearAllMocks();
  });

  it('reveals the full key exactly once after generating, then hides it on "Done"', async () => {
    vi.mocked(api.post).mockResolvedValue({
      id: 'k1',
      name: 'Zapier',
      keyPrefix: 'lsk_abcd1234',
      key: 'lsk_abcd1234deadbeef',
      scopes: ['full'],
      lastUsedAt: null,
      revokedAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
    });

    renderPanel();
    await waitFor(() => expect(listResource).toHaveBeenCalled());

    fireEvent.change(screen.getByPlaceholderText(/zapier integration/i), { target: { value: 'Zapier' } });
    fireEvent.click(screen.getByRole('button', { name: /generate/i }));

    await screen.findByText('lsk_abcd1234deadbeef');
    expect(screen.getByText(/shown once/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /done/i }));
    expect(screen.queryByText('lsk_abcd1234deadbeef')).not.toBeInTheDocument();
  });

  it('does not show the generate form without settings:manage', async () => {
    useAuthStore.setState({ user: { ...ADMIN, permissions: [] }, accessToken: 'token' });
    renderPanel();
    await waitFor(() => expect(listResource).toHaveBeenCalled());
    expect(screen.queryByPlaceholderText(/zapier integration/i)).not.toBeInTheDocument();
  });
});
