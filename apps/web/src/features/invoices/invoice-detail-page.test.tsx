import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import InvoiceDetailPage from './invoice-detail-page';
import { invoiceKeys } from './api';
import { useAuthStore } from '@/stores/auth';
import type { Invoice } from '@/types';

const invoice: Invoice = {
  id: 'inv1',
  invoiceNumber: 'INV-2026-0042',
  clientId: 'c1',
  client: { id: 'c1', name: 'Acme Pvt Ltd', gstin: '21AAAAA0000A1Z5' },
  status: 'sent',
  issueDate: '2026-10-01T00:00:00.000Z',
  dueDate: '2026-10-15T00:00:00.000Z',
  subtotal: '100000.00',
  cgstTotal: '9000.00',
  sgstTotal: '9000.00',
  igstTotal: '0.00',
  taxTotal: '18000.00',
  total: '118000.00',
  amountPaid: '0.00',
  balanceDue: '118000.00',
  placeOfSupply: 'Odisha',
  isInterState: false,
  items: [
    {
      id: 'i1',
      description: 'Website redesign',
      hsnSac: '998314',
      quantity: '1',
      unitPrice: '100000.00',
      taxableAmount: '100000.00',
      taxRate: '18',
      cgstAmount: '9000.00',
      sgstAmount: '9000.00',
      igstAmount: '0.00',
      total: '118000.00',
    },
  ],
};

function renderWith(inv: Invoice) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  qc.setQueryData(invoiceKeys.detail(inv.id), inv);
  qc.setQueryData(invoiceKeys.payments(inv.id), { data: [], meta: { page: 1, pageSize: 100, total: 0, totalPages: 0 } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[`/invoices/${inv.id}`]}>
        <Routes>
          <Route path="/invoices/:id" element={<InvoiceDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('InvoiceDetailPage', () => {
  it('renders CGST/SGST breakdown with INR formatting for an intra-state invoice', () => {
    useAuthStore.getState().setSession(
      { accessToken: 't', refreshToken: 'r' },
      { id: 'u', email: 'a@b.co', firstName: 'A', lastName: 'B', organizationId: 'o', role: 'admin', permissions: ['payments:write'] },
    );
    renderWith(invoice);
    expect(screen.getByRole('heading', { name: 'INV-2026-0042' })).toBeInTheDocument();
    const totals = screen.getAllByRole('definition').map((d) => d.textContent);
    expect(screen.getByText('CGST')).toBeInTheDocument();
    expect(screen.getByText('SGST')).toBeInTheDocument();
    expect(screen.queryByText('IGST')).not.toBeInTheDocument();
    expect(totals.some((t) => t?.replace(/\s/g, '') === '₹1,18,000.00')).toBe(true);
    expect(screen.getByText('Intra-state (CGST + SGST)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /record payment/i })).toBeInTheDocument();
  });

  it('shows IGST for inter-state and hides the payment button without permission', () => {
    useAuthStore.getState().setSession(
      { accessToken: 't', refreshToken: 'r' },
      { id: 'u', email: 'a@b.co', firstName: 'A', lastName: 'B', organizationId: 'o', role: 'member', permissions: [] },
    );
    renderWith({ ...invoice, id: 'inv2', isInterState: true, cgstTotal: '0.00', sgstTotal: '0.00', igstTotal: '18000.00' });
    const summary = screen.getByText('Subtotal (taxable value)').closest('dl') as HTMLElement;
    expect(within(summary).getByText('IGST')).toBeInTheDocument();
    expect(within(summary).queryByText('CGST')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /record payment/i })).not.toBeInTheDocument();
  });
});
