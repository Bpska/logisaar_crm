import type { PublicProposalDto } from './dto/proposal.dto';
import { ProposalsController, PublicProposalsController } from './proposals.controller';
import { formatRs, renderProposalPdf } from './proposals.pdf';

const proposal = (over: Partial<PublicProposalDto> = {}): PublicProposalDto => ({
  number: 'PRO-2026-0007',
  title: 'AI WhatsApp agent',
  status: 'sent',
  currency: 'INR',
  introduction: 'Thank you for the opportunity.',
  terms: '50% advance, 50% on go-live.',
  validUntil: '2026-12-31T00:00:00.000Z',
  sentAt: '2026-11-03T00:00:00.000Z',
  isExpired: false,
  canRespond: true,
  supplier: { name: 'Logisaar', legalName: 'Logisaar Technology', gstin: '21AAAAA0000A1Z5', address: 'Bhubaneswar, Odisha', email: 'hello@logisaar.in', phone: null, logoUrl: null },
  customer: { name: 'FinEdge Advisors', gstin: '29BBBBB1111B1Z5' },
  placeOfSupply: '29-Karnataka',
  isInterState: true,
  items: [
    { description: 'AI agent build', hsnSac: '998314', unit: 'project', billingType: 'one_time', quantity: '1.00', unitPrice: '450000.00', discount: '0.00', taxRate: '18.00', amount: '450000.00' },
    { description: 'Support retainer', hsnSac: '998313', unit: 'month', billingType: 'retainer', quantity: '3.00', unitPrice: '25000.00', discount: '5000.00', taxRate: '18.00', amount: '70000.00' },
  ],
  subtotal: '525000.00',
  discountTotal: '5000.00',
  cgstTotal: '0.00',
  sgstTotal: '0.00',
  igstTotal: '93600.00',
  taxTotal: '93600.00',
  total: '613600.00',
  acceptedAt: null,
  acceptedByName: null,
  rejectedAt: null,
  ...over,
});

describe('proposal PDF', () => {
  it('renders a non-empty PDF buffer', async () => {
    const buf = await renderProposalPdf(proposal(), { footer: 'https://crm.logisaar.in/p/abc' });
    expect(buf.length).toBeGreaterThan(1500);
    expect(buf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(buf.subarray(-6).toString('latin1')).toContain('%%EOF');
  });

  it('renders the accepted (e-signed) and intra-state variants', async () => {
    const buf = await renderProposalPdf(
      proposal({ isInterState: false, cgstTotal: '46800.00', sgstTotal: '46800.00', igstTotal: '0.00', status: 'accepted', acceptedAt: '2026-11-04T05:00:00.000Z', acceptedByName: 'Asha Rao' }),
      { acceptedByEmail: 'asha@finedge.in', acceptedIp: '203.0.113.7' },
    );
    expect(buf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  });

  it('formats INR with Indian digit grouping', () => {
    expect(formatRs('1234567.5')).toBe('Rs. 12,34,567.50');
  });

  it('staff and public endpoints stream it as application/pdf', async () => {
    const buffer = await renderProposalPdf(proposal());
    const staff = new ProposalsController({ pdf: jest.fn(async () => ({ buffer, filename: 'PRO-2026-0007.pdf' })) } as never);
    const file = await staff.pdf({} as never, 'id');
    expect(file.getHeaders()).toMatchObject({ type: 'application/pdf', disposition: 'inline; filename="PRO-2026-0007.pdf"', length: buffer.length });

    const pub = new PublicProposalsController({ pdf: jest.fn(async () => ({ buffer, filename: 'PRO 2026/7.pdf' })) } as never);
    const pubFile = await pub.pdf('tok');
    expect(pubFile.getHeaders().type).toBe('application/pdf');
    expect(pubFile.getHeaders().disposition).toBe('attachment; filename="PRO_2026_7.pdf"');
  });
});
