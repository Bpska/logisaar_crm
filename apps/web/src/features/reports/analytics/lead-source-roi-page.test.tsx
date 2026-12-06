import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import type * as apiModule from '@/lib/api';
import LeadSourceRoiPage from './lead-source-roi-page';
import type { LeadSourceRoiReport } from '../types';

vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof apiModule>('@/lib/api');
  return { ...actual, api: { ...actual.api, get: vi.fn() } };
});

const report: LeadSourceRoiReport = {
  range: { from: '2026-08-08T00:00:00.000Z', to: '2026-11-06T00:00:00.000Z' },
  totals: { leads: 30, convertedToClient: 6, conversionRatePercent: 20, wonDealValueInr: '450000.00', invoicedRevenueInr: '300000.00', collectedRevenueInr: '210000.00' },
  sources: [
    {
      source: 'website',
      leads: 20,
      convertedToClient: 5,
      won: 5,
      lost: 3,
      conversionRatePercent: 25,
      winRatePercent: 62.5,
      wonDealValueInr: '400000.00',
      invoicedRevenueInr: '250000.00',
      collectedRevenueInr: '200000.00',
      revenuePerLeadInr: '12500.00',
    },
    {
      source: 'referral',
      leads: 10,
      convertedToClient: 1,
      won: 1,
      lost: 0,
      conversionRatePercent: 10,
      winRatePercent: 100,
      wonDealValueInr: '50000.00',
      invoicedRevenueInr: '50000.00',
      collectedRevenueInr: '10000.00',
      revenuePerLeadInr: '5000.00',
    },
  ],
};

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/reports/lead-source-roi']}>
        <LeadSourceRoiPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('LeadSourceRoiPage', () => {
  afterEach(() => vi.clearAllMocks());

  it('renders totals and a per-source table from the API', async () => {
    vi.mocked(api.get).mockResolvedValue(report);
    renderPage();

    const table = await screen.findByRole('table');
    expect(api.get).toHaveBeenCalledWith('/reports/lead-source-roi', { from: undefined, to: undefined });
    const rows = within(table).getAllByRole('row');
    expect(within(rows[1] as HTMLElement).getByText('Website')).toBeInTheDocument();
    expect(within(rows[1] as HTMLElement).getByText('62.5%')).toBeInTheDocument();
    expect(within(rows[2] as HTMLElement).getByText('Referral')).toBeInTheDocument();
    expect(screen.getByText('Converted to client')).toBeInTheDocument();
    expect(screen.getByText('20%')).toBeInTheDocument();
  });

  it('refetches with the chosen date range', async () => {
    vi.mocked(api.get).mockResolvedValue(report);
    renderPage();
    await screen.findByRole('table');

    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-01-01' } });
    await waitFor(() =>
      expect(api.get).toHaveBeenLastCalledWith('/reports/lead-source-roi', { from: new Date('2026-01-01T00:00:00').toISOString(), to: undefined }),
    );
  });

  it('shows an empty state when no leads match', async () => {
    vi.mocked(api.get).mockResolvedValue({ ...report, sources: [] });
    renderPage();
    expect(await screen.findByText('No leads in this period')).toBeInTheDocument();
  });

  it('shows the error state when the request fails', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('boom'));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('boom');
  });
});
