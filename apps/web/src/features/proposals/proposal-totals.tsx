import { formatINR } from '@/lib/format';

export interface TotalsView {
  subtotal: string | number;
  discountTotal: string | number;
  cgstTotal: string | number;
  sgstTotal: string | number;
  igstTotal: string | number;
  total: string | number;
}

/** Subtotal / discount / CGST+SGST or IGST / total block. */
export function ProposalTotals({ totals, isInterState, placeOfSupply }: { totals: TotalsView; isInterState: boolean; placeOfSupply?: string | null }) {
  const row = (label: string, value: string | number, strong = false) => (
    <div className={strong ? 'flex justify-between border-t pt-2 text-base font-semibold' : 'flex justify-between text-sm'}>
      <span className={strong ? '' : 'text-muted-foreground'}>{label}</span>
      <span data-testid={`total-${label.toLowerCase().replace(/[^a-z]+/g, '-')}`}>{value}</span>
    </div>
  );
  return (
    <div className="ml-auto w-full max-w-xs space-y-1.5">
      {row('Subtotal', formatINR(totals.subtotal))}
      {Number(totals.discountTotal) > 0 && row('Discount', `- ${formatINR(totals.discountTotal)}`)}
      {isInterState ? (
        row('IGST', formatINR(totals.igstTotal))
      ) : (
        <>
          {row('CGST', formatINR(totals.cgstTotal))}
          {row('SGST', formatINR(totals.sgstTotal))}
        </>
      )}
      {row('Total', formatINR(totals.total), true)}
      <p className="text-right text-xs text-muted-foreground">
        {isInterState ? 'Inter-state supply (IGST)' : 'Intra-state supply (CGST + SGST)'}
        {placeOfSupply ? ` · Place of supply ${placeOfSupply}` : ''}
      </p>
    </div>
  );
}
