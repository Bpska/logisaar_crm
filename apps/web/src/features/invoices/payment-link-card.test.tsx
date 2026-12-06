import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Invoice } from '@/types';
import { PaymentLinkCard } from './payment-link-card';

const baseInvoice: Invoice = {
  id: 'inv1',
  invoiceNumber: 'INV-2026-0042',
  clientId: 'c1',
  status: 'sent',
  issueDate: '2026-10-01T00:00:00.000Z',
  dueDate: '2026-10-15T00:00:00.000Z',
  subtotal: '1000.00',
  cgstTotal: '90.00',
  sgstTotal: '90.00',
  igstTotal: '0.00',
  taxTotal: '180.00',
  total: '1180.00',
  amountPaid: '0.00',
  balanceDue: '1180.00',
};

function renderWith(invoice: Invoice) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <PaymentLinkCard invoice={invoice} />
    </QueryClientProvider>,
  );
}

describe('PaymentLinkCard', () => {
  it('shows a "Create payment link" button when no link exists yet', () => {
    renderWith(baseInvoice);
    expect(screen.getByRole('button', { name: /create payment link/i })).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('shows the Razorpay short link and a "Recreate" label once one exists', () => {
    renderWith({ ...baseInvoice, razorpayShortUrl: 'https://rzp.io/i/abc123' });
    expect(screen.getByRole('button', { name: /recreate payment link/i })).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /rzp\.io\/i\/abc123/i });
    expect(link).toHaveAttribute('href', 'https://rzp.io/i/abc123');
  });
});
