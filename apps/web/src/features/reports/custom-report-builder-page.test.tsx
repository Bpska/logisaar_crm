import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '@logisaar/shared-types';
import { api } from '@/lib/api';
import type * as apiModule from '@/lib/api';
import { listResource } from '@/lib/list';
import { useAuthStore } from '@/stores/auth';
import CustomReportBuilderPage from './custom-report-builder-page';
import type { CustomReport, CustomReportEntity, CustomReportResult } from './types';

vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof apiModule>('@/lib/api');
  return { ...actual, api: { ...actual.api, get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } };
});
vi.mock('@/lib/list', () => ({ listResource: vi.fn() }));

const USER = { id: 'u1', firstName: 'Admin', lastName: '', email: 'a@logisaar.in', role: 'owner', permissions: ['reports:read', 'reports:write', 'reports:delete'] } as unknown as AuthUser;

const entities: CustomReportEntity[] = [
  {
    entity: 'leads',
    permission: 'leads:read',
    fields: [
      { name: 'name', kind: 'string', groupable: true },
      { name: 'status', kind: 'enum', values: ['new', 'contacted', 'won'], groupable: true },
      { name: 'estimatedValue', kind: 'decimal', groupable: false },
      { name: 'createdAt', kind: 'date', groupable: false },
    ],
  },
];

const saved: CustomReport = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'New leads by status',
  entity: 'leads',
  fields: ['status', 'estimatedValue'],
  filters: { status: { in: ['new', 'contacted'] } },
  groupBy: 'status',
  createdById: 'u1',
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
};

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <CustomReportBuilderPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('CustomReportBuilderPage', () => {
  beforeEach(() => {
    useAuthStore.setState({ user: USER, accessToken: 'token' });
    vi.mocked(api.get).mockResolvedValue(entities);
    vi.mocked(listResource).mockResolvedValue({ data: [saved], meta: { page: 1, pageSize: 100, total: 1, totalPages: 1 } });
  });

  afterEach(() => {
    useAuthStore.setState({ user: null, accessToken: null });
    vi.clearAllMocks();
  });

  it('runs an ad-hoc query with columns + filter and shows the results', async () => {
    const result: CustomReportResult = {
      entity: 'leads',
      fields: ['name', 'status'],
      groupBy: null,
      columns: ['name', 'status'],
      rows: [
        { name: 'Acme Corp', status: 'new' },
        { name: 'Globex', status: 'new' },
      ],
      rowCount: 2,
      truncated: false,
    };
    vi.mocked(api.post).mockResolvedValue(result);
    renderPage();

    const runBtn = await screen.findByRole('button', { name: /^run$/i });
    expect(runBtn).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Name' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Status' }));

    fireEvent.click(screen.getByRole('button', { name: /add filter/i }));
    fireEvent.change(screen.getByLabelText('Filter field'), { target: { value: 'status' } });
    // enum fields allow only eq / in
    const opOptions = within(screen.getByLabelText('Filter operator')).getAllByRole('option').map((o) => o.getAttribute('value'));
    expect(opOptions).toEqual(['eq', 'in']);
    fireEvent.change(screen.getByLabelText('Filter value'), { target: { value: 'new' } });

    fireEvent.click(runBtn);

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/reports/custom/run', { entity: 'leads', fields: ['name', 'status'], filters: { status: { eq: 'new' } }, groupBy: undefined }),
    );
    expect(await screen.findByText('Acme Corp')).toBeInTheDocument();
    expect(screen.getByText('Globex')).toBeInTheDocument();
    expect(screen.getByText('2 rows')).toBeInTheDocument();
  });

  it('opens a saved report, re-runs it, and saves changes with PATCH', async () => {
    vi.mocked(api.post).mockResolvedValue({
      entity: 'leads',
      fields: saved.fields,
      groupBy: 'status',
      columns: ['status', 'count', 'estimatedValue_sum'],
      rows: [{ status: 'new', count: 3, estimatedValue_sum: '90000.00' }],
      rowCount: 1,
      truncated: false,
    } satisfies CustomReportResult);
    vi.mocked(api.patch).mockResolvedValue(saved);
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: `Run ${saved.name}` }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith(`/reports/custom/${saved.id}/run`));
    expect(await screen.findByText('Estimated value (sum)')).toBeInTheDocument();
    expect(screen.getByText('90000.00')).toBeInTheDocument();

    // definition was loaded into the builder
    expect(screen.getByLabelText('Group by')).toHaveValue('status');
    expect(screen.getByLabelText('Filter value')).toHaveValue('new, contacted');
    expect(screen.getByLabelText('Report name')).toHaveValue(saved.name);

    fireEvent.click(screen.getByRole('button', { name: /update/i }));
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith(`/reports/custom/${saved.id}`, {
        entity: 'leads',
        fields: ['status', 'estimatedValue'],
        filters: { status: { in: ['new', 'contacted'] } },
        groupBy: 'status',
        name: saved.name,
      }),
    );
  });

  it('hides save / delete without write and delete permissions', async () => {
    useAuthStore.setState({ user: { ...USER, permissions: ['reports:read'] } as AuthUser });
    renderPage();
    await screen.findByRole('button', { name: `Run ${saved.name}` });
    expect(screen.queryByLabelText('Report name')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: `Delete ${saved.name}` })).not.toBeInTheDocument();
  });
});
