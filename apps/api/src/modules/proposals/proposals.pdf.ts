import PDFDocument from 'pdfkit';
import type { PublicProposalDto } from './dto/proposal.dto';

const inr = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Built-in PDF fonts have no rupee glyph, so amounts are printed as "Rs. 1,23,456.00". */
export const formatRs = (v: string | number): string => `Rs. ${inr.format(Number(v))}`;
const date = (iso: string | null): string => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '-');

export interface ProposalPdfExtras {
  /** Footer line, e.g. the public link. */
  footer?: string;
  acceptedByEmail?: string | null;
  acceptedIp?: string | null;
}

/**
 * Renders a GST-compliant proposal (quotation) PDF: supplier + GSTIN, customer + GSTIN,
 * place of supply, HSN/SAC per line, CGST/SGST (intra-state) or IGST (inter-state) split,
 * totals, terms and, once accepted, the typed-name e-acceptance record.
 */
export function renderProposalPdf(p: PublicProposalDto, extras: ProposalPdfExtras = {}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: `${p.number} ${p.title}`, Author: p.supplier.name, Subject: 'Proposal' } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const left = doc.page.margins.left;
    const width = doc.page.width - left - doc.page.margins.right;
    const muted = '#555555';

    // Header: supplier block + document title
    doc.font('Helvetica-Bold').fontSize(16).fillColor('#111111').text(p.supplier.legalName ?? p.supplier.name, left, 48, { width: width * 0.6 });
    doc.font('Helvetica').fontSize(9).fillColor(muted);
    if (p.supplier.address) doc.text(p.supplier.address, { width: width * 0.6 });
    if (p.supplier.gstin) doc.text(`GSTIN: ${p.supplier.gstin}`);
    const contact = [p.supplier.email, p.supplier.phone].filter(Boolean).join('  |  ');
    if (contact) doc.text(contact);
    const afterSupplier = doc.y;

    doc.font('Helvetica-Bold').fontSize(18).fillColor('#111111').text('PROPOSAL / QUOTATION', left, 48, { width, align: 'right' });
    doc.font('Helvetica').fontSize(9).fillColor(muted);
    doc.text(`No.: ${p.number}`, { width, align: 'right' });
    doc.text(`Date: ${date(p.sentAt)}`, { width, align: 'right' });
    doc.text(`Valid until: ${date(p.validUntil)}`, { width, align: 'right' });
    doc.text(`Status: ${p.status.toUpperCase()}`, { width, align: 'right' });

    doc.y = Math.max(afterSupplier, doc.y) + 14;
    doc.moveTo(left, doc.y).lineTo(left + width, doc.y).strokeColor('#dddddd').stroke();
    doc.moveDown(0.8);

    // Customer + place of supply
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#111111').text('Prepared for', left);
    doc.font('Helvetica').fontSize(10).text(p.customer.name ?? '-');
    if (p.customer.gstin) doc.fontSize(9).fillColor(muted).text(`GSTIN: ${p.customer.gstin}`);
    doc.fontSize(9).fillColor(muted).text(`Place of supply: ${p.placeOfSupply ?? '-'}  (${p.isInterState ? 'inter-state: IGST' : 'intra-state: CGST + SGST'})`);
    doc.moveDown(0.6);
    doc.font('Helvetica-Bold').fontSize(13).fillColor('#111111').text(p.title);
    if (p.introduction) doc.moveDown(0.3).font('Helvetica').fontSize(10).fillColor('#222222').text(p.introduction, { width });
    doc.moveDown(0.8);

    // Line items table
    const cols = [
      { key: '#', w: 0.05, align: 'left' as const },
      { key: 'Description', w: 0.37, align: 'left' as const },
      { key: 'HSN/SAC', w: 0.1, align: 'left' as const },
      { key: 'Qty', w: 0.1, align: 'right' as const },
      { key: 'Rate', w: 0.14, align: 'right' as const },
      { key: 'GST %', w: 0.08, align: 'right' as const },
      { key: 'Amount', w: 0.16, align: 'right' as const },
    ];
    const drawRow = (cells: string[], bold = false): void => {
      if (doc.y > doc.page.height - 140) doc.addPage();
      const y = doc.y;
      let x = left;
      let height = 0;
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).fillColor('#111111');
      cells.forEach((cell, i) => {
        const w = cols[i]!.w * width;
        height = Math.max(height, doc.heightOfString(cell, { width: w - 6 }));
        doc.text(cell, x + 3, y, { width: w - 6, align: cols[i]!.align });
        x += w;
      });
      doc.y = y + height + 6;
      doc.moveTo(left, doc.y - 3).lineTo(left + width, doc.y - 3).strokeColor('#eeeeee').stroke();
    };
    doc.rect(left, doc.y - 2, width, 16).fill('#f3f4f6');
    doc.fillColor('#111111');
    drawRow(cols.map((c) => c.key), true);
    p.items.forEach((it, i) => {
      const desc = Number(it.discount) > 0 ? `${it.description}\n(discount ${formatRs(it.discount)})` : it.description;
      const qty = `${inr.format(Number(it.quantity))}${it.unit ? ` ${it.unit}` : ''}`;
      drawRow([String(i + 1), desc, it.hsnSac ?? '-', qty, formatRs(it.unitPrice), Number(it.taxRate).toFixed(2), formatRs(it.amount)]);
    });

    // Totals
    doc.moveDown(0.6);
    const totals: [string, string][] = [['Subtotal', formatRs(p.subtotal)]];
    if (Number(p.discountTotal) > 0) totals.push(['Discount', `- ${formatRs(p.discountTotal)}`]);
    totals.push(['Taxable value', formatRs(Number(p.subtotal) - Number(p.discountTotal))]);
    if (p.isInterState) totals.push(['IGST', formatRs(p.igstTotal)]);
    else totals.push(['CGST', formatRs(p.cgstTotal)], ['SGST', formatRs(p.sgstTotal)]);
    const tx = left + width * 0.55;
    const tw = width * 0.45;
    for (const [label, value] of totals) {
      const y = doc.y;
      doc.font('Helvetica').fontSize(9).fillColor(muted).text(label, tx, y, { width: tw / 2 });
      doc.fillColor('#111111').text(value, tx + tw / 2, y, { width: tw / 2, align: 'right' });
      doc.moveDown(0.25);
    }
    const y = doc.y + 2;
    doc.moveTo(tx, y).lineTo(tx + tw, y).strokeColor('#999999').stroke();
    doc.font('Helvetica-Bold').fontSize(11).text(`Total (${p.currency})`, tx, y + 5, { width: tw / 2 });
    doc.text(formatRs(p.total), tx + tw / 2, y + 5, { width: tw / 2, align: 'right' });
    doc.x = left;
    doc.moveDown(1.5);

    if (p.terms) {
      doc.font('Helvetica-Bold').fontSize(10).fillColor('#111111').text('Terms & conditions', left, doc.y, { width });
      doc.font('Helvetica').fontSize(9).fillColor('#222222').text(p.terms, { width });
      doc.moveDown(0.8);
    }

    // E-acceptance record
    if (p.acceptedAt) {
      doc.font('Helvetica-Bold').fontSize(10).fillColor('#166534').text('Accepted electronically', left, doc.y, { width });
      doc.font('Helvetica').fontSize(9).fillColor('#222222');
      doc.text(`Signed (typed name): ${p.acceptedByName ?? '-'}${extras.acceptedByEmail ? ` <${extras.acceptedByEmail}>` : ''}`);
      doc.text(`Timestamp: ${new Date(p.acceptedAt).toISOString()}${extras.acceptedIp ? `  |  IP: ${extras.acceptedIp}` : ''}`);
      doc.moveDown(0.8);
    } else if (p.rejectedAt) {
      doc.font('Helvetica-Bold').fontSize(10).fillColor('#991b1b').text(`Changes requested on ${date(p.rejectedAt)}`, left, doc.y, { width });
    }

    if (extras.footer) {
      doc.font('Helvetica').fontSize(8).fillColor(muted).text(extras.footer, left, doc.page.height - doc.page.margins.bottom - 12, { width, align: 'center', lineBreak: false });
    }
    doc.end();
  });
}
