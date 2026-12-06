import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PublicProposal } from '@logisaar/shared-types';
import PublicProposalPage from './public-proposal-page';

const proposal: PublicProposal = {
  number: 'PRO-2026-0042',
  title: 'Website + SEO',
  status: 'viewed',
  currency: 'INR',
  introduction: 'Hello',
  terms: 'Net 15',
  validUntil: '2099-01-01T00:00:00.000Z',
  sentAt: '2026-11-01T00:00:00.000Z',
  isExpired: false,
  canRespond: true,
  supplier: { name: 'Logisaar', legalName: 'Logisaar Technology', gstin: '21AAAAA0000A1Z5', address: 'Bhubaneswar', email: null, phone: null, logoUrl: null },
  customer: { name: 'Kalinga Hospitals', gstin: null },
  placeOfSupply: '21-Odisha',
  isInterState: false,
  items: [{ description: 'Website build', hsnSac: '998314', unit: 'project', billingType: 'one_time', quantity: '1.00', unitPrice: '100000.00', discount: '0.00', taxRate: '18.00', amount: '100000.00' }],
  subtotal: '100000.00',
  discountTotal: '0.00',
  cgstTotal: '9000.00',
  sgstTotal: '9000.00',
  igstTotal: '0.00',
  taxTotal: '18000.00',
  total: '118000.00',
  acceptedAt: null,
  acceptedByName: null,
  rejectedAt: null,
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/p/tok123']}>
        <Routes>
          <Route path="/p/:token" element={<PublicProposalPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('PublicProposalPage', () => {
  it('shows the proposal with CGST/SGST and accepts it with a typed name', async () => {
    const accepted = { ...proposal, status: 'accepted', canRespond: false, acceptedAt: '2026-11-03T10:00:00.000Z', acceptedByName: 'Priya Mishra' };
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST' && url.endsWith('/public/proposals/tok123/accept')) return json({ proposal: accepted, projectId: 'p1', invoiceId: 'i1', dealId: 'd1' });
      return json(proposal);
    });
    vi.stubGlobal('fetch', fetchMock);
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Website + SEO' })).toBeInTheDocument();
    expect(screen.getByTestId('total-cgst')).toHaveTextContent('9,000');
    expect(screen.queryByTestId('total-igst')).not.toBeInTheDocument();

    await userEvent.type(screen.getByLabelText(/full name/i), 'Priya Mishra');
    await userEvent.type(screen.getByLabelText(/^email/i), 'priya@example.in');
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: /accept proposal/i }));

    expect(await screen.findByText('Proposal accepted')).toBeInTheDocument();
    expect(screen.getByText(/project has been set up/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /client portal/i })).toHaveAttribute('href', '/portal/invoices/i1');
    const call = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ name: 'Priya Mishra', email: 'priya@example.in' });
    expect((call?.[1]?.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it('shows an invalid-link message for unknown tokens', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ statusCode: 404, message: 'This proposal link is not valid' }, 404)));
    renderPage();
    await waitFor(() => expect(screen.getByText("This link isn't valid")).toBeInTheDocument());
  });
});
