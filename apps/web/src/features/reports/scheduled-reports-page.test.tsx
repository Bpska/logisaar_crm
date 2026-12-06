import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '@logisaar/shared-types';
import { api } from '@/lib/api';
import type * as apiModule from '@/lib/api';
import { listResource } from '@/lib/list';
import { useAuthStore } from '@/stores/auth';
import ScheduledReportsPage, { toScheduleInput } from './scheduled-reports-page';
import type { CustomReport, ScheduledReport } from './types';

vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof apiModule>('@/lib/api');
  return { ...actual, api: { ...actual.api, get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } };
});
vi.mock('@/lib/list', () => ({ listResource: vi.fn() }));

const USER = { id: 'u1', firstName: 'Admin', lastName: '', email: 'a@logisaar.in', role: 'owner', permissions: ['reports:read', 'reports:write', 'reports:delete'] } as unknown as AuthUser;

const schedule: ScheduledReport = {
  id: '22222222-2222-2222-2222-222222222222',
  name: 'Weekly funnel',
  reportType: 'sales_funnel',
  filters: { rangeDays: 7 },
  recipients: ['owner@logisaar.in', 'sales@logisaar.in'],
  frequency: 'weekly',
  format: 'pdf',
  lastRunAt: null,
  nextRunAt: '2026-11-10T03:30:00.000Z',
  createdById: 'u1',
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
};

const customReport: CustomReport = {
  id: '33333333-3333-3333-3333-333333333333',
  name: 'Overdue invoices',
  entity: 'invoices',
  fields: ['invoiceNumber', 'balanceDue'],
  filters: null,
  groupBy: null,
  createdById: 'u1',
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
};

const page = <T,>(data: T[]) => ({ data, meta: { page: 1, pageSize: 100, total: data.length, totalPages: 1 } });

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <ScheduledReportsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('ScheduledReportsPage', () => {
  beforeEach(() => {
    useAuthStore.setState({ user: USER, accessToken: 'token' });
    vi.mocked(listResource).mockImplementation(((path: string) =>
      Promise.resolve(path === '/reports/scheduled' ? page([schedule]) : page([customReport]))) as unknown as typeof listResource);
  });

  afterEach(() => {
    useAuthStore.setState({ user: null, accessToken: null });
    vi.clearAllMocks();
  });

  it('lists schedules with report, recipients and run times', async () => {
    renderPage();
    const row = (await screen.findByText('Weekly funnel')).closest('tr') as HTMLElement;
    expect(within(row).getByText('Sales funnel · last 7d')).toBeInTheDocument();
    expect(within(row).getByText('owner@logisaar.in, sales@logisaar.in')).toBeInTheDocument();
    expect(within(row).getByText('Never')).toBeInTheDocument();
    expect(within(row).getByText('PDF')).toBeInTheDocument();
  });

  it('creates a schedule for a saved custom report', async () => {
    vi.mocked(api.post).mockResolvedValue({ ...schedule, id: 'new' });
    renderPage();
    await screen.findByText('Weekly funnel');

    fireEvent.click(screen.getByRole('button', { name: /new schedule/i }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Monthly overdue' } });
    fireEvent.change(within(dialog).getByLabelText('Report'), { target: { value: 'custom' } });
    fireEvent.change(await within(dialog).findByLabelText('Saved custom report'), { target: { value: customReport.id } });
    fireEvent.change(within(dialog).getByLabelText('Recipients'), { target: { value: 'a@logisaar.in,\nb@logisaar.in' } });
    fireEvent.change(within(dialog).getByLabelText('Frequency'), { target: { value: 'monthly' } });
    fireEvent.change(within(dialog).getByLabelText('Format'), { target: { value: 'csv' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /create schedule/i }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/reports/scheduled', {
        name: 'Monthly overdue',
        reportType: 'custom',
        filters: { customReportId: customReport.id },
        recipients: ['a@logisaar.in', 'b@logisaar.in'],
        frequency: 'monthly',
        format: 'csv',
      }),
    );
  });

  it('validates recipients before submitting', async () => {
    renderPage();
    await screen.findByText('Weekly funnel');
    fireEvent.click(screen.getByRole('button', { name: /new schedule/i }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Bad' } });
    fireEvent.change(within(dialog).getByLabelText('Recipients'), { target: { value: 'not-an-email' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /create schedule/i }));
    expect(await within(dialog).findByText('Invalid email: not-an-email')).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('sends a schedule now', async () => {
    vi.mocked(api.post).mockResolvedValue({ id: schedule.id, fileName: 'funnel.pdf', bytes: 1000, emailsQueued: 2, lastRunAt: '2026-11-06T00:00:00.000Z', nextRunAt: schedule.nextRunAt });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Send Weekly funnel now' }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith(`/reports/scheduled/${schedule.id}/run`));
  });

  it('is read-only without reports:write / reports:delete', async () => {
    useAuthStore.setState({ user: { ...USER, permissions: ['reports:read'] } as AuthUser });
    renderPage();
    await screen.findByText('Weekly funnel');
    expect(screen.queryByRole('button', { name: /new schedule/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send Weekly funnel now' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete Weekly funnel' })).not.toBeInTheDocument();
  });
});

describe('toScheduleInput', () => {
  const base = { name: ' X ', reportType: 'dashboard' as const, customReportId: '', rangeDays: '', recipients: 'a@b.co', frequency: 'daily' as const, format: 'pdf' as const, nextRunAt: '' };

  it('omits filters for an unranged report on create, and clears them on edit', () => {
    expect(toScheduleInput(base, { editing: false, nextRunAtChanged: false })).toEqual({ name: 'X', reportType: 'dashboard', recipients: ['a@b.co'], frequency: 'daily', format: 'pdf' });
    expect(toScheduleInput(base, { editing: true, nextRunAtChanged: false }).filters).toEqual({});
  });

  it('sends rangeDays for ranged reports and nextRunAt only when changed on edit', () => {
    const v = { ...base, reportType: 'sla' as const, rangeDays: '30', nextRunAt: '2026-12-01T09:00' };
    expect(toScheduleInput(v, { editing: false, nextRunAtChanged: false })).toMatchObject({ filters: { rangeDays: 30 }, nextRunAt: new Date('2026-12-01T09:00').toISOString() });
    expect(toScheduleInput(v, { editing: true, nextRunAtChanged: false })).not.toHaveProperty('nextRunAt');
  });
});
